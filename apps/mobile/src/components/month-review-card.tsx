import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useMonthCloses } from '@/api/queries';
import { isolate } from '@/lib/bidi';
import { wholeUnits } from '@/lib/envelope';
import { formatMoney } from '@/lib/money';
import { money } from './money-text';
import { Button, Icon } from './ui';
import { Pressable } from '@/components/pressable';
import { addMonths, currentMonth, monthDay, monthLabel } from '@/lib/dates';
import { monthReview } from '@/lib/history';
import { isRTL, t } from '@/lib/i18n';
import { appDirText } from '@/lib/rtl';
import { useColors } from '@/lib/theme';
import { fontFamily } from '@/lib/tokens';

const DISMISSED = 'month-review-dismissed:';
// How long into a month the card stays, unless closed sooner.
const UNTIL_DAY = 10;

// P1-18: the first days of a month, how the one before went, envelope by envelope: which went
// over, which kept money to spare, and a way to set this month's budgets from it (the Budgets
// screen suggests each one from past months). Once per month; ✕ hides it until the next.
export function MonthReviewCard({ currency }: { currency: string }) {
  const c = useColors();
  const prev = addMonths(currentMonth(), -1);
  const close = (useMonthCloses().data ?? []).find((x) => x.budget_month === prev);
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(DISMISSED + prev)
      .then((v) => setDismissed(!!v))
      .catch(() => setDismissed(false));
  }, [prev]);

  if (!close || dismissed !== false || monthDay().day > UNTIL_DAY) return null;
  const r = monthReview(close.snapshot ?? []);
  if (r.cap <= 0) return null;
  // A name in the other script, then an amount: a direction mark of the app's on both sides
  // keeps "אוכל בחוץ +₪215" in order in an English line (isolates don't hold on every browser).
  const mark = isRTL() ? '\u200F' : '\u200E';
  const name = (x: string) => `${mark}${x}${mark}`;
  // the + inside the amount, so it can't drift to the other side of a Hebrew name
  const plus = (x: number) => isolate(formatMoney(wholeUnits(x), currency, { sign: true }));
  const over = r.over.slice(0, 3).map((x) => `${name(x.name)} ${plus(x.by)}`);
  const under = r.under.slice(0, 3).map((x) => `${name(x.name)} ${money(x.left, currency)}`);
  const net = r.cap - r.spent;

  return (
    <View style={[s.card, { backgroundColor: c.cell }]}>
      <View style={s.head}>
        <Icon name="calendar" size={20} color={c.tint} />
        <Text {...appDirText()} style={[s.title, { color: c.label }]} accessibilityRole="header">
          {t.monthReview.title(monthLabel(prev))}
        </Text>
        <Pressable
          hitSlop={12}
          onPress={() => {
            setDismissed(true);
            AsyncStorage.setItem(DISMISSED + prev, '1').catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel={t.banner.dismiss}>
          <Icon name="xmark.circle.fill" size={20} color={c.tertiaryLabel} />
        </Pressable>
      </View>
      <Text {...appDirText()} style={[s.text, { color: net >= 0 ? c.green : c.red }]}>
        {net >= 0 ? t.monthReview.under(money(net, currency), money(r.cap, currency)) : t.monthReview.over(money(-net, currency), money(r.cap, currency))}
      </Text>
      {over.length ? (
        <Text {...appDirText()} style={[s.text, { color: c.label }]}>
          {t.monthReview.wentOver(over.join(', '))}
        </Text>
      ) : null}
      {under.length ? (
        <Text {...appDirText()} style={[s.text, { color: c.label }]}>
          {t.monthReview.toSpare(under.join(', '))}
        </Text>
      ) : null}
      <Button title={t.monthReview.adjust(monthLabel(currentMonth()))} kind="plain" onPress={() => router.push('/settings/budgets')} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 14, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontFamily: fontFamily.body, fontSize: 17, fontWeight: '700' },
  text: { fontFamily: fontFamily.body, fontSize: 15, lineHeight: 21 },
});
