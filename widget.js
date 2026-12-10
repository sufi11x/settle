// Android home-screen widget: net balance, to receive, to pay, top contacts.
// The app writes a ready-made summary to storage; the widget only draws it.
import React from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlexWidget, TextWidget, ImageWidget } from 'react-native-android-widget';

export const WIDGET_NAME = 'Balance';
const KEY = 'settle:widget';
const BG = '#0C0C0E';
const SURFACE = '#18181B';
const TEXT = '#FFFFFF';
const SUB = '#8E8E96';
const POS = '#1FE08C';
const NEG = '#FF4D5E';

export function BalanceWidget({ data, width = 250, height = 110 }) {
  const d = data || {};
  const roomy = height >= 170;
  const colorFor = (n) => (n > 0 ? POS : n < 0 ? NEG : TEXT);
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: BG, borderRadius: 22, padding: 16, flexDirection: 'column', justifyContent: roomy ? 'flex-start' : 'center' }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <ImageWidget image={require('./assets/logo-mark.png')} imageWidth={16} imageHeight={16} />
        <TextWidget text={d.locked ? '  Settle · locked' : '  Net balance'} style={{ fontSize: 12, color: SUB, fontFamily: 'Inter_500Medium' }} />
      </FlexWidget>
      <TextWidget
        text={d.locked ? '••••' : d.netText || '—'}
        style={{ fontSize: width < 200 ? 24 : 30, color: d.locked ? TEXT : colorFor(d.net || 0), fontFamily: 'Inter_800ExtraBold', marginTop: 4 }}
        maxLines={1}
        truncate="END"
      />
      {!d.locked && (
        <FlexWidget style={{ flexDirection: 'row', marginTop: 4, width: 'match_parent' }}>
          <TextWidget text={d.receiveText || ''} style={{ fontSize: 12, color: POS, fontFamily: 'Inter_600SemiBold' }} />
          <TextWidget text=" in  " style={{ fontSize: 12, color: SUB }} />
          <TextWidget text={d.payText || ''} style={{ fontSize: 12, color: NEG, fontFamily: 'Inter_600SemiBold' }} />
          <TextWidget text=" out" style={{ fontSize: 12, color: SUB }} />
        </FlexWidget>
      )}
      {roomy && !d.locked && (d.top || []).length > 0 && (
        <FlexWidget style={{ flexDirection: 'column', marginTop: 12, width: 'match_parent' }}>
          {(d.top || []).slice(0, Math.max(1, Math.floor((height - 120) / 34))).map((c, i) => (
            <FlexWidget
              key={i}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: 'match_parent', backgroundColor: SURFACE, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, marginTop: i ? 6 : 0 }}
            >
              <TextWidget text={c.name} style={{ fontSize: 13, color: TEXT, fontFamily: 'Inter_500Medium' }} maxLines={1} truncate="END" />
              <TextWidget text={c.amount} style={{ fontSize: 13, color: c.owesYou ? POS : NEG, fontFamily: 'Inter_600SemiBold' }} />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
      {!d.netText && !d.locked && <TextWidget text="Open Settle to load your balance" style={{ fontSize: 11, color: SUB, marginTop: 4 }} />}
    </FlexWidget>
  );
}

async function readData() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || 'null');
  } catch (e) {
    return null;
  }
}

export async function widgetTaskHandler(props) {
  const { widgetInfo, widgetAction, renderWidget } = props;
  if (widgetAction === 'WIDGET_DELETED' || widgetInfo.widgetName !== WIDGET_NAME) return;
  const data = await readData();
  renderWidget(<BalanceWidget data={data} width={widgetInfo.width} height={widgetInfo.height} />);
}

let lastSaved = '';
// Called by the app whenever balances change.
export async function updateWidget(summary) {
  if (Platform.OS !== 'android') return;
  const json = JSON.stringify(summary);
  if (json === lastSaved) return;
  lastSaved = json;
  try {
    await AsyncStorage.setItem(KEY, json);
    const { requestWidgetUpdate } = require('react-native-android-widget');
    await requestWidgetUpdate({
      widgetName: WIDGET_NAME,
      renderWidget: (info) => <BalanceWidget data={summary} width={info.width} height={info.height} />,
      widgetNotFound: () => {},
    });
  } catch (e) {}
}
