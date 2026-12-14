import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useSyncExternalStore, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import {
  newTransactionId,
  useAddTransaction,
  useCategories,
  useCreateInstallments,
  useDeleteTransaction,
  useExpenseTemplates,
  useHousehold,
  useOverview,
  useSuggestedCategory,
} from '@/api/queries';
import type { Category } from '@/api/types';
import { money } from '@/components/money-text';
import { useToast } from '@/components/toast';
import { DateField } from '@/components/date-field';
import { InstallmentPicker } from '@/components/installment-picker';
import { KindToggle } from '@/components/kind-toggle';
import { CategoryIcon, ErrorText, Field, Icon, Section } from '@/components/ui';
import { lookOf } from '@/lib/category-look';
import { dayChipLabel, onDay, todayYmd, ymd } from '@/lib/dates';
import { envelopeStatus } from '@/lib/envelope';
import { errorMessage } from '@/lib/errors';
import { t } from '@/lib/i18n';
import { CURRENCIES, formatMoney, minorToInput, parseMoneyInput } from '@/lib/money';
import { useIsOnline } from '@/lib/query';
import { moneyText, tokens, useColors } from '@/lib/theme';
import { useScheme } from '@/lib/appearance';
import { Pressable } from '@/components/pressable';
import { appDirText, dirProps } from '@/lib/rtl';
import { goBack } from '@/lib/nav';

const DRAFT_KEY = 'hl-add-draft';
// How many envelopes show before "More": two rows of four, the ones used most (sort order).
const FIRST = 8;

// Opened cold from the Shortcut's deep link there is nothing to go back to.
const close = () => goBack('/overview');

// S1, direction D (docs/design/c4/prototype.html): the amount on our own keypad, so the phone's
// keyboard never covers the envelopes, and a tap on an envelope saves. "Save to …" at the
// bottom saves to the marked one. Before saving the sheet says what the expense will do to the
// envelope; after, the toast says what it did. Everything else (refund, currency, date,
// installments, name, note) is under More details. Also the target of finpace://add?... from
// the Shortcut's failure path (US-C3), so it keeps a local draft while offline.
export default function AddExpense() {
  const c = useColors();
  const dark = useScheme() === 'dark';
  // P1-8: `title`, `category` and `refund` come from Duplicate on an expense's details, and
  // `category` from tapping an envelope on Overview.
  const params = useLocalSearchParams<{
    amount?: string;
    currency?: string;
    merchant?: string;
    occurred_at?: string;
    title?: string;
    category?: string;
    refund?: string;
  }>();
  const hh = useHousehold();
  const cats = useCategories();
  const month = useOverview();
  const add = useAddTransaction();
  const del = useDeleteTransaction();
  const split = useCreateInstallments();
  const toast = useToast();
  const [payments, setPayments] = useState(1);
  const online = useIsOnline();
  const base = hh.data?.household?.base_currency ?? 'ILS';

  const [amount, setAmount] = useState(params.amount ?? '');
  const [currency, setCurrency] = useState(params.currency?.toUpperCase() ?? base);
  const [title, setTitle] = useState(params.title ?? params.merchant ?? '');
  const [note, setNote] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(params.category ?? null);
  const [refund, setRefund] = useState(params.refund === '1');
  const linked = params.occurred_at && !isNaN(new Date(params.occurred_at).getTime()) ? new Date(params.occurred_at) : null;
  const [day, setDay] = useState(linked ? ymd(linked) : todayYmd());
  const [details, setDetails] = useState(false);
  const [allEnvelopes, setAllEnvelopes] = useState(false);
  // what's missing when a save was tried: the amount, or which envelope
  const [nudge, setNudge] = useState<'amount' | 'envelope' | null>(null);
  // Name first: "Shufersal" brings back its envelope (and, from a repeat expense, its amount).
  // Opened with a name already (Duplicate, the Shortcut's deep link), it starts on the amount.
  const [startOnName] = useState(() => !(params.title || params.merchant));
  const nameRef = useRef<TextInput>(null);
  const amountRef = useRef<TextInput>(null);

  // Restore a draft saved while offline, unless the deep link brought fresh data.
  useEffect(() => {
    if (params.amount || params.merchant || params.title) return;
    AsyncStorage.getItem(DRAFT_KEY).then((raw) => {
      if (!raw) return;
      const d = JSON.parse(raw);
      setAmount(d.amount ?? '');
      setTitle(d.title ?? '');
      setCurrency(d.currency ?? base);
      setCategoryId(d.categoryId ?? null);
      if (d.day && d.day <= todayYmd()) setDay(d.day);
      setRefund(!!d.refund);
      if (Number.isInteger(d.payments) && d.payments >= 1 && d.payments <= 36) setPayments(d.payments);
    });
  }, [params.amount, params.merchant, params.title, base]);

  // P1-8: repeat expenses one tap away, and a category picked from the title.
  const templates = useExpenseTemplates();
  const [typedTitle, setTypedTitle] = useState(title);
  useEffect(() => {
    const timer = setTimeout(() => setTypedTitle(title), 300);
    return () => clearTimeout(timer);
  }, [title]);
  const suggestion = useSuggestedCategory(categoryId ? '' : typedTitle).data;
  const envelopes = (cats.data ?? []).filter((x) => !x.archived_at && !x.hidden && x.kind === 'expense');
  const suggestedId = suggestion && envelopes.some((x) => x.id === suggestion.category_id) ? suggestion.category_id : null;
  // Marked for "Save to …": the one picked, else the suggestion. Never the first envelope by
  // default: a quick Save filed expenses under rent.
  const selected = categoryId ?? suggestedId ?? null;
  // While the name is typed, the repeat expenses that match it stay one tap away.
  const typed = title.trim().toLocaleLowerCase();
  const matches = (templates.data ?? []).filter((tpl) => !typed || (tpl.title.toLocaleLowerCase().includes(typed) && tpl.title.toLocaleLowerCase() !== typed));
  const applyTemplate = (tpl: { title: string; category_id: string; amount_minor: number; currency: string }) => {
    setTitle(tpl.title);
    setCategoryId(tpl.category_id);
    setAmount(minorToInput(tpl.amount_minor));
    setCurrency(tpl.currency);
    amountRef.current?.focus();
  };

  const minor = parseMoneyInput(amount);
  const count = refund ? 1 : payments;
  const busy = add.isPending || split.isPending;
  const thisMonth = new Map((month.data?.categories ?? []).map((x) => [x.id, x]));
  // Only this month's share counts against the envelope: one payment of an installment plan.
  const effect = (id: string | null, m: number | null) => {
    const o = id ? thisMonth.get(id) : null;
    if (!o || !m || o.cap == null || o.cap <= 0) return null;
    const now = refund ? -m : Math.round(m / count);
    return { before: envelopeStatus(o.cap, o.spent), after: envelopeStatus(o.cap, o.spent + now) };
  };
  const name = (id: string | null) => envelopes.find((x) => x.id === id)?.name ?? '';

  async function save(id: string | null = selected) {
    if (!minor) {
      setNudge('amount');
      amountRef.current?.focus();
      return;
    }
    if (!id) {
      setNudge('envelope');
      return;
    }
    // a tap on an envelope saves too, so the same rule as the Save button: every payment at least 1 agora
    if (!id || !hh.data?.household || !hh.data.me || busy || (count > 1 && minor < count)) return;
    if (!online) return saveDraft(id);
    const categoryName = name(id);
    const fx = currency === base ? effect(id, minor) : null;
    const expense = {
      id: newTransactionId(),
      householdId: hh.data.household.id,
      userId: hh.data.me.user_id,
      title: title.trim() || (refund ? t.add.refundTitle(categoryName) : categoryName) || t.common.expense,
      amountMinor: refund ? -minor : minor,
      currency,
      categoryId: id,
      // Today: the moment of saving. Another day keeps the time of day (the deep link's, or now).
      occurredAt: linked && ymd(linked) === day ? linked.toISOString() : day === todayYmd() ? new Date().toISOString() : onDay(day, linked ?? new Date()),
      note: note.trim() || null,
      rawMerchant: params.merchant ?? null,
    };
    const worse = fx && fx.after.state !== 'none' && fx.after.state !== fx.before.state && fx.after.state !== 'ok';
    const done = () => {
      if (Platform.OS === 'ios') Haptics.notificationAsync(worse ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success);
      const after = fx?.after;
      const outcome =
        after && after.state !== 'none'
          ? after.state === 'over'
            ? t.add.savedOver(money(-after.left, base))
            : after.state === 'close'
              ? t.add.savedClose(money(after.left, base))
              : t.add.savedLeft(money(after.left, base))
          : '';
      toast({
        message: t.add.saved(formatMoney(minor, currency), categoryName) + outcome,
        action: { label: t.common.undo, onPress: () => del.mutate(expense.id) },
      });
      close();
    };
    // T7: one payment in the base currency is shown at once and the sheet closes; the save goes
    // on behind it. The draft is kept until the server has it, so a refusal loses nothing.
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ amount, title, currency, categoryId: id, day, refund, payments }));
    if (count === 1 && currency === base) {
      add
        .mutateAsync(expense)
        .then(() => AsyncStorage.removeItem(DRAFT_KEY))
        .catch((e) => toast({ message: t.add.saveFailed(errorMessage(e)) }));
      return done();
    }
    // Installments need the saved expense, and another currency the server's rate: wait for it.
    // QA-6: a refusal (no rate for that day, say) stays on the sheet and says why, next to Save.
    let saved: string;
    try {
      saved = await add.mutateAsync(expense);
    } catch (e) {
      toast({ message: errorMessage(e) });
      return;
    }
    if (count > 1) {
      try {
        await split.mutateAsync({ transactionId: saved, count });
      } catch {
        toast({ message: t.add.splitFailed });
      }
    }
    await AsyncStorage.removeItem(DRAFT_KEY);
    done();
  }

  async function saveDraft(id: string | null = selected) {
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ amount, title, currency, categoryId: id, day, refund, payments }));
    close();
  }

  // A tap on an envelope saves once there's an amount; without one it marks the envelope.
  function pick(cat: Category) {
    setCategoryId(cat.id);
    if (minor) {
      setNudge(null);
      save(cat.id);
    }
    else {
      setNudge('amount');
      amountRef.current?.focus();
    }
  }

  // The phone's own number keyboard types the amount: digits and one point (a comma counts as
  // one), up to 7 whole digits and 2 after the point.
  function typeAmount(text: string) {
    setNudge(null);
    const [whole = '', ...rest] = text.replace(/,/g, '.').replace(/[^0-9.]/g, '').split('.');
    const w = whole.replace(/^0+(?=\d)/, '').slice(0, 7);
    setAmount(rest.length ? `${w || '0'}.${rest.join('').slice(0, 2)}` : w);
  }

  // Web: Escape closes, as the keypad's keyboard shortcuts did.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const keyboardFree = useKeyboardFreeHeight();
  // A long amount shrinks to fit its half of the row instead of running off the screen.
  const amountSize = Math.min(type.display.fontSize, Math.floor(170 / (Math.max(amount.length, 1) * 0.62)));

  const fx = currency === base ? effect(selected, minor) : null;
  const prompt = nudge
    ? { text: nudge === 'amount' ? t.add.amountFirst : t.add.envelopeFirst, color: c.close }
    : fx && fx.after.state !== 'none'
      ? fx.after.state === 'over'
        ? { text: t.add.willGoOver(name(selected), money(-fx.after.left, base)), color: c.over }
        : fx.after.state === 'close'
          ? { text: t.add.willLeaveOnly(name(selected), money(fx.after.left, base)), color: c.close }
          : { text: t.add.willLeave(name(selected), money(fx.after.left, base)), color: c.text2 }
      : { text: t.add.prompt, color: c.text2 };
  const visible = allEnvelopes ? envelopes : envelopes.slice(0, FIRST);
  const envelopeLabel = (cat: Category) => {
    const o = thisMonth.get(cat.id);
    const st = envelopeStatus(o?.cap, o?.spent ?? 0);
    return st.state === 'over'
      ? t.add.envelopeOverA11y(cat.name, money(-st.left, base))
      : st.state === 'none'
        ? cat.name
        : t.add.envelopeA11y(cat.name, money(st.left, base));
  };
  const canSave = !!minor && !!selected && !busy && (count === 1 || (minor ?? 0) >= count);

  return (
    <View style={[keyboardFree ? { height: keyboardFree } : { flex: 1 }, { backgroundColor: c.raised }]}>
      <View style={s.column}>
      <View style={s.head}>
        <Text style={[s.title, { color: c.text }]} accessibilityRole="header">
          {refund ? t.add.newRefund : t.add.addExpense}
        </Text>
        <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={t.common.cancel} style={s.closeBtn}>
          <Icon name="xmark" size={20} color={c.text2} />
        </Pressable>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
        {/* Name first, so an expense isn't saved under its envelope's name; the amount is next. */}
        <View style={[s.nameBox, { backgroundColor: c.bg, borderColor: title.trim() ? c.line : 'transparent' }]}>
          <Icon name="pencil" size={16} color={c.text3 as string} />
          <TextInput
            ref={nameRef}
            value={title}
            onChangeText={setTitle}
            autoFocus={startOnName}
            placeholder={t.add.namePlaceholder}
            placeholderTextColor={c.text3 as string}
            accessibilityLabel={t.add.nameA11y}
            nativeID="title"
            // no browser suggestions of earlier entries; the repeat expenses below do that job
            autoComplete="off"
            maxLength={80}
            autoCorrect={false}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => amountRef.current?.focus()}
            {...appDirText()}
            style={[s.nameInput, { color: c.text }]}
          />
          {title ? (
            <Pressable onPress={() => setTitle('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.common.remove}>
              <Icon name="xmark.circle.fill" size={18} color={c.text3 as string} />
            </Pressable>
          ) : null}
        </View>

        {!amount && matches.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recents} keyboardShouldPersistTaps="handled">
            {matches.map((tpl) => (
              <Pressable
                key={tpl.title}
                onPress={() => applyTemplate(tpl)}
                accessibilityRole="button"
                accessibilityLabel={t.add.fillIn(tpl.title, formatMoney(tpl.amount_minor, tpl.currency))}
                style={[s.recent, { backgroundColor: c.bg }]}>
                <Text style={[s.recentTitle, { color: c.text }]} numberOfLines={1}>
                  {tpl.title}
                </Text>
                <Text style={[s.recentMeta, { color: c.text2 }]}>{formatMoney(tpl.amount_minor, tpl.currency)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {/* The number ends at the middle and the currency starts there, in both languages. */}
        <View style={s.amountRow} {...dirProps('ltr')}>
          <TextInput
            ref={amountRef}
            value={amount}
            onChangeText={typeAmount}
            inputMode="decimal"
            keyboardType="decimal-pad"
            autoFocus={!startOnName}
            placeholder="0"
            placeholderTextColor={c.text3 as string}
            onSubmitEditing={() => save()}
            accessibilityLabel={`${refund ? t.add.refundAmount : t.add.amount} (${currency === 'ILS' ? '₪' : currency})`}
            nativeID="amount"
            style={[s.amount, s.amountInput, { color: refund ? c.positive : c.text, fontSize: amountSize, lineHeight: amountSize + 4 }]}
          />
          <Text style={[s.amount, s.currency, { color: amount ? (refund ? c.positive : c.text) : c.text3, fontSize: amountSize, lineHeight: amountSize + 4 }]} aria-hidden>
            {currency === 'ILS' ? '₪' : currency}
          </Text>
        </View>
        <Text {...appDirText()} style={[s.prompt, { color: prompt.color }]} accessibilityLiveRegion="polite">
          {prompt.text}
        </Text>

        <View style={s.chips}>
          <Chip label={day === todayYmd() ? t.dates.today : dayChipLabel(day)} icon="calendar" onPress={() => setDetails(true)} />
          <Chip label={t.add.moreDetails} icon="slider.horizontal.3" selected={details} onPress={() => setDetails((x) => !x)} />
        </View>

        {details ? (
          <View style={s.details}>
            <KindToggle refund={refund} onChange={setRefund} />
            <DateField value={day} onChange={setDay} />
            <View style={s.currencies}>
              {CURRENCIES.map((cur) => (
                <Chip key={cur} label={cur} selected={currency === cur} onPress={() => setCurrency(cur)} />
              ))}
            </View>
            {currency !== base ? <Text style={[s.hint, { color: c.text2 }]}>{t.add.converted(base)}</Text> : null}
            {!refund ? <InstallmentPicker value={payments} onChange={setPayments} totalMinor={minor} currency={currency} /> : null}
            <Section>
              <Field label={t.add.note} value={note} onChangeText={setNote} placeholder={t.common.optional} last />
            </Section>
          </View>
        ) : null}

        {keyboardFree ? null : <View style={s.picks} accessibilityRole="radiogroup">
          {visible.map((cat) => {
            const o = thisMonth.get(cat.id);
            const st = envelopeStatus(o?.cap, o?.spent ?? 0);
            const look = tokens.categoryColors[lookOf(cat).color][dark ? 'dark' : 'light'];
            const on = cat.id === selected;
            return (
              <Pressable
                key={cat.id}
                onPress={() => pick(cat)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityHint={minor ? t.add.envelopeSaveHint : undefined}
                accessibilityLabel={envelopeLabel(cat)}
                style={({ pressed }) => [
                  s.pick,
                  { backgroundColor: c.bg },
                  on && { borderColor: c.action, borderWidth: 2 },
                  pressed && { transform: [{ scale: 0.97 }] },
                ]}>
                <Svg style={s.flap} width="100%" height={10} viewBox="0 0 100 10" preserveAspectRatio="none">
                  <Polygon points="0,0 100,0 50,10" fill={look.base} />
                </Svg>
                <CategoryIcon symbol={cat.sf_symbol} categoryId={cat.id} size={26} />
                <Text numberOfLines={2} style={[s.pickName, { color: c.text }]}>
                  {cat.name}
                </Text>
                {st.state !== 'none' ? (
                  <Text style={[s.pickLeft, { color: st.state === 'over' ? c.over : st.state === 'close' ? c.close : c.text2 }]}>
                    {st.state === 'over' ? `+${money(-st.left, base)}` : money(st.left, base)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
          {!allEnvelopes && envelopes.length > FIRST ? (
            <Pressable
              onPress={() => setAllEnvelopes(true)}
              accessibilityRole="button"
              accessibilityLabel={t.add.moreEnvelopesA11y(envelopes.length - FIRST)}
              style={[s.pick, s.more, { backgroundColor: c.fill }]}>
              <Icon name="ellipsis" size={20} color={c.text2} />
              <Text style={[s.pickName, { color: c.text2 }]}>{t.add.moreEnvelopes}</Text>
            </Pressable>
          ) : null}
        </View>}
        {!online ? <Text style={[s.hint, { color: c.text2 }]}>{t.add.offline}</Text> : null}
        <ErrorText error={add.error} />
      </ScrollView>

      <View style={[s.bottom, { borderTopColor: c.line }]}>
        {/* While the keyboard is up it covers the grid, so the envelopes come up as one row
            here, in the bar iOS keeps above the keyboard; a tap still saves. */}
        {keyboardFree ? (
          <ScrollView
            horizontal
            style={s.stripScroll}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.strip}
            accessibilityRole="radiogroup">
            {/* the marked one first, so it shows without scrolling */}
            {[...envelopes].sort((x, y) => Number(y.id === selected) - Number(x.id === selected)).map((cat) => {
              const o = thisMonth.get(cat.id);
              const st = envelopeStatus(o?.cap, o?.spent ?? 0);
              const on = cat.id === selected;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => pick(cat)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityHint={minor ? t.add.envelopeSaveHint : undefined}
                  accessibilityLabel={envelopeLabel(cat)}
                  style={[s.stripItem, { backgroundColor: c.bg, borderColor: on ? c.action : 'transparent' }]}>
                  <CategoryIcon symbol={cat.sf_symbol} categoryId={cat.id} size={20} />
                  <View>
                    <Text numberOfLines={1} style={[s.pickName, { color: c.text }]}>{cat.name}</Text>
                    {st.state !== 'none' ? (
                      <Text style={[s.pickLeft, { color: st.state === 'over' ? c.over : st.state === 'close' ? c.close : c.text2 }]}>
                        {st.state === 'over' ? `+${money(-st.left, base)}` : money(st.left, base)}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <Pressable
          onPress={() => (online ? save() : saveDraft())}
          accessibilityRole="button"
          accessibilityState={{ disabled: online ? !canSave : !minor }}
          style={({ pressed }) => [
            s.save,
            { backgroundColor: (online ? canSave : !!minor) ? (pressed ? c.actionPressed : c.action) : c.disabledBg },
          ]}>
          <Text style={[s.saveText, { color: (online ? canSave : !!minor) ? c.onAction : c.disabledText }]} numberOfLines={1}>
            {!online ? t.add.saveDraft : !selected ? t.add.pickEnvelope : refund ? t.add.saveRefund : t.add.saveIn(name(selected))}
          </Text>
        </Pressable>
      </View>
      </View>
    </View>
  );
}

// Web: the height the keyboard leaves free, while it's up. iOS lays the keyboard over the page
// instead of shrinking it, so without this the save button would sit under the keyboard.
function useKeyboardFreeHeight(): number | null {
  return useSyncExternalStore(
    (onChange) => {
      const vv = Platform.OS === 'web' && typeof window !== 'undefined' ? window.visualViewport : null;
      vv?.addEventListener('resize', onChange);
      return () => vv?.removeEventListener('resize', onChange);
    },
    () => {
      const vv = Platform.OS === 'web' && typeof window !== 'undefined' ? window.visualViewport : null;
      return vv && vv.height < window.innerHeight - 100 ? Math.round(vv.height) : null;
    },
    () => null,
  );
}

function Chip({ label, icon, selected, onPress }: { label: string; icon?: string; selected?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={[s.chip, { backgroundColor: selected ? c.text : c.surface, borderColor: selected ? c.text : c.line }]}>
      {icon ? <Icon name={icon} size={15} color={selected ? c.bg : c.text} /> : null}
      <Text style={[s.chipText, { color: selected ? c.bg : c.text }]}>{label}</Text>
    </Pressable>
  );
}

const { space, radius, type, contentMaxWidth } = tokens;
const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space[4], paddingTop: space[4], paddingBottom: space[1] },
  title: { ...type.label },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: space[4], gap: space[3] },
  amount: { ...type.display, textAlign: 'center', writingDirection: 'ltr' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  amountInput: { flex: 1, textAlign: 'right', padding: 0, minWidth: 0 },
  currency: { flex: 1, textAlign: 'left' },
  prompt: { ...type.secondary, fontWeight: '600', textAlign: 'center', marginTop: -space[2], marginHorizontal: space[4] },
  nameBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    marginHorizontal: space[4],
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.tile,
    borderWidth: 1,
  },
  // 16px or more, or iOS Safari zooms the page in on focus.
  nameInput: { flex: 1, fontFamily: type.body.fontFamily, fontSize: 17, paddingVertical: 10, minWidth: 0 },
  chips: { flexDirection: 'row', justifyContent: 'center', gap: space[2], flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1 },
  chipText: { ...type.secondary },
  recents: { gap: space[2], paddingHorizontal: space[4] },
  recent: { borderRadius: radius.tile, paddingHorizontal: 16, paddingVertical: space[2], minHeight: 44, justifyContent: 'center', maxWidth: 180 },
  recentTitle: { ...type.secondary, fontWeight: '600' },
  recentMeta: { ...type.caption, ...moneyText },
  details: { gap: space[3] },
  currencies: { flexDirection: 'row', gap: space[2], justifyContent: 'center' },
  hint: { ...type.caption, textAlign: 'center', marginHorizontal: space[8] },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: space[4] },
  pick: {
    width: '23.5%',
    minHeight: 76,
    borderRadius: radius.tile,
    paddingTop: 16,
    paddingBottom: 6,
    paddingHorizontal: 2,
    alignItems: 'center',
    gap: 2,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  more: { justifyContent: 'center', paddingTop: 6 },
  strip: { gap: space[2], paddingHorizontal: space[4] },
  // edge to edge, past the bar's own padding
  stripScroll: { marginHorizontal: -space[4] },
  stripItem: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 52, paddingHorizontal: 12, borderRadius: radius.tile, borderWidth: 2 },
  flap: { position: 'absolute', top: 0, start: 0, end: 0 },
  pickName: { ...type.caption, fontWeight: '600', textAlign: 'center' },
  // 12 is the smallest text in the app; 11 was hard to read at a glance in a shop
  pickLeft: { ...type.caption, ...moneyText, fontSize: 12, lineHeight: 15 },
  bottom: { paddingHorizontal: space[4], paddingTop: space[2], paddingBottom: space[6], gap: space[2], borderTopWidth: StyleSheet.hairlineWidth },
  // Q2: on a tablet or a computer the pad stays phone-sized, centred.
  column: { flex: 1, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' },
  save: { minHeight: 54, borderRadius: radius.tile + 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[4] },
  saveText: { ...type.label, fontSize: 18 },
});
