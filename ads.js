// Ads in Settle — free plan only. Pro users never see an ad.
// - One native ad card at the bottom of the Home contact list.
// - Rewarded ad, always the user's choice: on the Pro sheet for invoices and Excel export,
//   "Watch a short ad to unlock once" gives one extra invoice or one Excel export.
// Ads are limited to the "G" rating. Every call is wrapped so the ad library can never close the app.
import React, { Component, useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Image } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import mobileAds, {
  AdsConsent, MaxAdContentRating, TestIds, RewardedAd, RewardedAdEventType, AdEventType,
  NativeAd, NativeAdView, NativeAsset, NativeAssetType, NativeMediaView,
} from 'react-native-google-mobile-ads';

const extra = Constants.expoConfig?.extra || {};
const NATIVE_ID = __DEV__ ? TestIds.NATIVE : (extra.admobNative && extra.admobNative !== 'TEST' ? extra.admobNative : TestIds.NATIVE);
const REWARDED_ID = __DEV__ ? TestIds.REWARDED : (extra.admobRewarded && extra.admobRewarded !== 'TEST' ? extra.admobRewarded : TestIds.REWARDED);

const C = { surface: '#18181B', line: '#2A2A2F', text: '#FFFFFF', sub: '#9A9AA3', faint: '#5C5C66', accent: '#AB9FF2', onAccent: '#0C0C0E' };
const F = { r: 'Inter_400Regular', m: 'Inter_500Medium', s: 'Inter_600SemiBold', b: 'Inter_700Bold' };

let ready = null;
export function initAds() {
  if (ready) return ready;
  ready = (async () => {
    try {
      // consent form where the law requires it (EEA, UK, Switzerland); elsewhere returns at once
      await AdsConsent.gatherConsent().catch(() => {});
      const info = await AdsConsent.getConsentInfo().catch(() => ({ canRequestAds: true }));
      if (info && info.canRequestAds === false) return false;
      await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.G, tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false });
      await mobileAds().initialize();
      return true;
    } catch (e) {
      ready = null; // try again next time
      return false;
    }
  })();
  return ready;
}

export async function privacyOptionsRequired() {
  try {
    const info = await AdsConsent.getConsentInfo();
    return info?.privacyOptionsRequirementStatus === 'REQUIRED';
  } catch (e) {
    return false;
  }
}
export function openPrivacyOptions() {
  try {
    return AdsConsent.showPrivacyOptionsForm().catch(() => {});
  } catch (e) {
    return Promise.resolve();
  }
}

// ---------- unlock credits earned by watching an ad ----------
const CREDIT_KEY = 'settle:adcredits';
let credits = { invoices: 0, excel: 0 };
const listeners = new Set();
AsyncStorage.getItem(CREDIT_KEY)
  .then((r) => {
    if (r) credits = { ...credits, ...JSON.parse(r) };
    listeners.forEach((f) => f(credits));
  })
  .catch(() => {});
function saveCredits(next) {
  credits = next;
  AsyncStorage.setItem(CREDIT_KEY, JSON.stringify(next)).catch(() => {});
  listeners.forEach((f) => f(next));
}
export const creditFor = (kind) => credits[kind] || 0;
export function spendCredit(kind) {
  if (!credits[kind]) return false;
  saveCredits({ ...credits, [kind]: credits[kind] - 1 });
  return true;
}
export function useCredits() {
  const [c, setC] = useState(credits);
  useEffect(() => {
    listeners.add(setC);
    return () => listeners.delete(setC);
  }, []);
  return c;
}

// ---------- rewarded ad ----------
// state: 'idle' | 'loading' | 'ready' | 'none' (no ad available) | 'showing'
export function useRewarded(active) {
  const [state, setState] = useState('idle');
  const adRef = useRef(null);
  const earned = useRef(false);
  const onDone = useRef(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const subs = [];
    setState('loading');
    initAds().then((ok) => {
      if (!live) return;
      if (!ok) return setState('none');
      try {
        const ad = RewardedAd.createForAdRequest(REWARDED_ID);
        adRef.current = ad;
        subs.push(ad.addAdEventListener(RewardedAdEventType.LOADED, () => live && setState('ready')));
        subs.push(ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => (earned.current = true)));
        subs.push(ad.addAdEventListener(AdEventType.ERROR, () => live && setState('none')));
        subs.push(
          ad.addAdEventListener(AdEventType.CLOSED, () => {
            const cb = onDone.current;
            onDone.current = null;
            if (live) setState('idle');
            cb && cb(earned.current);
            earned.current = false;
          })
        );
        ad.load();
      } catch (e) {
        setState('none');
      }
    });
    return () => {
      live = false;
      subs.forEach((u) => {
        try {
          u && u();
        } catch (e) {}
      });
      adRef.current = null;
    };
  }, [active]);
  // shows the ad; when it closes, gives one credit of `kind` if the user watched to the end
  const show = useCallback(
    (kind, after) => {
      const ad = adRef.current;
      if (!ad || state !== 'ready') return;
      onDone.current = (ok) => {
        if (ok) saveCredits({ ...credits, [kind]: (credits[kind] || 0) + 1 });
        after && after(ok);
      };
      setState('showing');
      try {
        ad.show().catch(() => setState('none'));
      } catch (e) {
        setState('none');
      }
    },
    [state]
  );
  return { state, show };
}

// ---------- native ad card ----------
class Quiet extends Component {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch() {}
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

function NativeCard({ style }) {
  const [ad, setAd] = useState(null);
  useEffect(() => {
    let live = true;
    let loaded = null;
    initAds().then(async (ok) => {
      if (!ok || !live) return;
      try {
        loaded = await NativeAd.createForAdRequest(NATIVE_ID, { startVideoMuted: true });
        if (live) setAd(loaded);
        else loaded.destroy();
      } catch (e) {}
    });
    return () => {
      live = false;
      try {
        loaded && loaded.destroy();
      } catch (e) {}
    };
  }, []);
  if (!ad) return null;
  const ratio = ad.mediaContent?.aspectRatio > 0 ? ad.mediaContent.aspectRatio : 16 / 9;
  return (
    <NativeAdView nativeAd={ad} style={[{ backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 14, marginHorizontal: 20, marginTop: 16 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {ad.icon?.url ? (
          <NativeAsset assetType={NativeAssetType.ICON}>
            <Image source={{ uri: ad.icon.url }} style={{ width: 40, height: 40, borderRadius: 10 }} />
          </NativeAsset>
        ) : null}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ backgroundColor: 'rgba(171,159,242,0.16)', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
              <Text style={{ fontFamily: F.b, fontSize: 10, color: C.accent }}>Ad</Text>
            </View>
            {ad.advertiser ? (
              <NativeAsset assetType={NativeAssetType.ADVERTISER}>
                <Text numberOfLines={1} style={{ fontFamily: F.m, fontSize: 11.5, color: C.faint, flexShrink: 1 }}>{ad.advertiser}</Text>
              </NativeAsset>
            ) : null}
          </View>
          <NativeAsset assetType={NativeAssetType.HEADLINE}>
            <Text numberOfLines={2} style={{ fontFamily: F.s, fontSize: 14.5, color: C.text, marginTop: 2 }}>{ad.headline}</Text>
          </NativeAsset>
        </View>
      </View>
      {ad.body ? (
        <NativeAsset assetType={NativeAssetType.BODY}>
          <Text numberOfLines={2} style={{ fontFamily: F.r, fontSize: 12.5, color: C.sub, marginTop: 8 }}>{ad.body}</Text>
        </NativeAsset>
      ) : null}
      {ad.mediaContent ? <NativeMediaView resizeMode="cover" style={{ width: '100%', aspectRatio: ratio, maxHeight: 220, minHeight: 120, borderRadius: 12, marginTop: 10, overflow: 'hidden' }} /> : null}
      {ad.callToAction ? (
        <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
          <Text style={{ fontFamily: F.s, fontSize: 14, color: C.onAccent, backgroundColor: C.accent, borderRadius: 12, overflow: 'hidden', textAlign: 'center', paddingVertical: 11, marginTop: 12 }}>{ad.callToAction}</Text>
        </NativeAsset>
      ) : null}
    </NativeAdView>
  );
}

export function AdNative(props) {
  return (
    <Quiet>
      <NativeCard {...props} />
    </Quiet>
  );
}
