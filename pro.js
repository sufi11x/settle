// Settle Pro: Google Play Billing via expo-iap.
// Products to create in Play Console (Monetize → Products):
//   Subscription  "settle_pro"           with base plans "monthly" and "yearly"
//   In-app product "settle_pro_lifetime" (one-time purchase)
// Prices come from Google Play, so they show in each user's own currency.
import { Platform, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSession, isReviewer, onAuthChange } from './cloud';

let IAP = null;
try {
  IAP = require('expo-iap');
} catch (e) {}

export const PRO_SUB = 'settle_pro';
export const PRO_LIFETIME = 'settle_pro_lifetime';
const PRO_IDS = [PRO_SUB, PRO_LIFETIME];
// Test builds (not for the store) have Pro switched on so every feature can be tried.
export const TEST_UNLOCK = !!Constants.expoConfig?.extra?.proUnlocked;
export const FREE_INVOICES = 3;
export const FREE_SHARES = 2; // free users can share their ledger with up to 2 people; joining is always free
const KEY = 'settle:pro';
// If Google Play can't be reached, a previously confirmed Pro stays on for this long.
const GRACE = 7 * 86400000;

export const PRO_FEATURES = [
  { icon: 'refresh-cw', title: 'Cloud backup & sync', body: 'All your contacts on every phone, backed up online' },
  { icon: 'users', title: 'Share with everyone', body: `Free plan shares with ${FREE_SHARES} people · joining is always free` },
  { icon: 'file-text', title: 'Unlimited invoices', body: `Free plan includes ${FREE_INVOICES}` },
  { icon: 'grid', title: 'Excel export', body: 'Every transaction in a spreadsheet' },
  { icon: 'image', title: 'Your logo on PDFs', body: 'Branded invoices and statements' },
  { icon: 'eye-off', title: 'No ads', body: 'A clean, ad-free Settle' },
];

const periodLabel = (iso) => {
  // ISO 8601 billing period such as P1M, P1Y, P1W
  const m = /^P(\d+)([DWMY])$/.exec(iso || '');
  if (!m) return '';
  const n = Number(m[1]);
  const u = { D: 'day', W: 'week', M: 'month', Y: 'year' }[m[2]];
  return n === 1 ? u : `${n} ${u}s`;
};

const trialLabel = (iso) => {
  const m = /^P(\d+)([DWMY])$/.exec(iso || '');
  if (!m) return 'free';
  const days = Number(m[1]) * { D: 1, W: 7, M: 30, Y: 365 }[m[2]];
  return m[2] === 'M' ? `${m[1]}-month` : `${days}-day`;
};

function plansFrom(products) {
  const plans = [];
  for (const p of products || []) {
    if (p.id === PRO_SUB && Array.isArray(p.subscriptionOffers)) {
      const byBase = {};
      for (const o of p.subscriptionOffers) {
        const base = o.basePlanIdAndroid || o.id;
        if (!o.offerTokenAndroid) continue;
        const phases = o.pricingPhasesAndroid?.pricingPhaseList || [];
        const trial = phases.find((ph) => Number(ph.priceAmountMicros) === 0);
        // prefer an offer with a free trial, otherwise the plain base plan
        if (!byBase[base] || (trial && !byBase[base].trial)) {
          const full = phases[phases.length - 1] || {};
          byBase[base] = {
            key: base,
            type: 'subs',
            sku: p.id,
            offerToken: o.offerTokenAndroid,
            price: full.formattedPrice || o.displayPrice,
            micros: Number(full.priceAmountMicros || 0),
            period: periodLabel(full.billingPeriod),
            trial: trial ? trialLabel(trial.billingPeriod) : null,
          };
        }
      }
      plans.push(...Object.values(byBase));
    }
    if (p.id === PRO_LIFETIME) {
      plans.push({ key: 'lifetime', type: 'in-app', sku: p.id, price: p.displayPrice, period: null, micros: Number(p.price || 0) * 1e6 });
    }
  }
  const rank = { month: 0, year: 1 };
  plans.sort((a, b) => (a.type !== b.type ? (a.type === 'subs' ? -1 : 1) : (rank[a.period] ?? 2) - (rank[b.period] ?? 2)));
  // savings badge for a yearly plan vs paying monthly
  const monthly = plans.find((x) => x.period === 'month');
  const yearly = plans.find((x) => x.period === 'year');
  if (monthly && yearly && monthly.micros > 0) {
    const save = Math.round((1 - yearly.micros / (monthly.micros * 12)) * 100);
    if (save >= 5) yearly.badge = `Save ${save}%`;
  }
  return plans;
}

export function usePro({ onMessage } = {}) {
  const [pro, setPro] = useState({ active: TEST_UNLOCK, productId: TEST_UNLOCK ? 'test' : null, ready: TEST_UNLOCK });
  const [plans, setPlans] = useState([]);
  const [storeState, setStoreState] = useState(TEST_UNLOCK ? 'test' : 'loading'); // loading | ready | unavailable | test
  const [busy, setBusy] = useState(false);
  const [reviewer, setReviewer] = useState(false); // Google Play review account only
  const msg = useRef(onMessage);
  msg.current = onMessage;

  const save = (s) => {
    setPro(s);
    AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
  };

  const apply = useCallback((list) => {
    const owned = (list || []).find((p) => PRO_IDS.includes(p.productId) && p.purchaseState === 'purchased' && !p.isSuspendedAndroid);
    save({ active: !!owned, productId: owned?.productId || null, ready: true, checkedAt: Date.now() });
    return owned;
  }, []);

  const finish = async (p) => {
    try {
      if (!p.isAcknowledgedAndroid) await IAP.finishTransaction({ purchase: p, isConsumable: false });
    } catch (e) {}
  };

  const refresh = useCallback(async (quiet = true) => {
    if (TEST_UNLOCK || !IAP) return;
    try {
      const list = await IAP.getAvailablePurchases();
      for (const p of list || []) if (PRO_IDS.includes(p.productId) && p.purchaseState === 'purchased') await finish(p);
      const owned = apply(list);
      if (!quiet) msg.current?.(owned ? 'Pro restored' : 'No Pro purchase found', owned ? 'Settle Pro is active on this phone.' : 'This Google account has no active Settle Pro purchase.');
    } catch (e) {
      if (!quiet) msg.current?.('Could not check purchases', 'Make sure you are online and signed in to Google Play.');
    }
  }, []);

  useEffect(() => {
    if (TEST_UNLOCK) return;
    let subs = [];
    let alive = true;
    (async () => {
      // last known state first, so Pro doesn't flicker off while Play loads
      try {
        const c = JSON.parse((await AsyncStorage.getItem(KEY)) || 'null');
        if (c && alive) setPro({ ...c, active: !!c.active && Date.now() - (c.checkedAt || 0) < GRACE, ready: true });
      } catch (e) {}
      if (!IAP || Platform.OS !== 'android') {
        alive && setStoreState('unavailable');
        return;
      }
      try {
        await IAP.initConnection();
        subs.push(
          IAP.purchaseUpdatedListener(async (p) => {
            if (!PRO_IDS.includes(p.productId)) return;
            setBusy(false);
            if (p.purchaseState === 'pending') {
              msg.current?.('Payment pending', 'Pro will switch on as soon as Google Play confirms your payment.');
              return;
            }
            if (p.purchaseState !== 'purchased') return;
            await finish(p);
            apply([p]);
            msg.current?.('Welcome to Settle Pro', 'Thank you! Every Pro feature is now unlocked.');
          })
        );
        subs.push(
          IAP.purchaseErrorListener((err) => {
            setBusy(false);
            if (IAP.isUserCancelledError?.(err)) return;
            msg.current?.('Purchase failed', err?.message || 'Google Play could not complete the purchase.');
          })
        );
        const [s, l] = await Promise.all([
          IAP.fetchProducts({ skus: [PRO_SUB], type: 'subs' }).catch(() => []),
          IAP.fetchProducts({ skus: [PRO_LIFETIME], type: 'in-app' }).catch(() => []),
        ]);
        if (!alive) return;
        const p = plansFrom([...(s || []), ...(l || [])]);
        setPlans(p);
        setStoreState(p.length ? 'ready' : 'unavailable');
        await refresh(true);
      } catch (e) {
        alive && setStoreState('unavailable');
      }
    })();
    return () => {
      alive = false;
      subs.forEach((x) => x?.remove?.());
      IAP?.endConnection?.().catch?.(() => {});
    };
  }, []);

  useEffect(() => {
    getSession().then((x) => setReviewer(isReviewer(x?.user?.email))).catch(() => {});
    return onAuthChange((x) => setReviewer(isReviewer(x?.user?.email)));
  }, []);

  const buy = async (plan) => {
    if (!IAP || !plan) return;
    setBusy(true);
    try {
      if (plan.type === 'subs') {
        await IAP.requestPurchase({ type: 'subs', request: { google: { skus: [plan.sku], subscriptionOffers: [{ sku: plan.sku, offerToken: plan.offerToken }] } } });
      } else {
        await IAP.requestPurchase({ type: 'in-app', request: { google: { skus: [plan.sku] } } });
      }
    } catch (e) {
      setBusy(false);
      if (!IAP.isUserCancelledError?.(e)) msg.current?.('Purchase failed', e?.message || 'Google Play could not start the purchase.');
    }
  };

  const manage = () => {
    const sku = pro.productId === PRO_SUB ? `&sku=${PRO_SUB}` : '';
    Linking.openURL(`https://play.google.com/store/account/subscriptions?package=${Constants.expoConfig?.android?.package || 'app.settle.ledger'}${sku}`).catch(() => {});
  };

  return { active: !!pro.active || reviewer, productId: pro.productId, ready: pro.ready, test: TEST_UNLOCK, plans, storeState, busy, buy, restore: () => refresh(false), manage };
}
