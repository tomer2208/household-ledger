# מפרט השורטקאט

## Session 0.1: ספייק echo

**מטרה:** לתעד בדיוק מה אוטומציית Wallet Transaction שולחת, לפני שכותבים את `/capture` האמיתי.

- Endpoint: `https://npwqqtdtqupacofkzqgr.supabase.co/functions/v1/echo` (פרויקט `household-ledger-dev`).
- קוד: `supabase/functions/echo/index.ts`. נמחק אחרי Phase 0.
- כל בקשה נרשמת ביומן כשורה אחת שמתחילה ב-`SPIKE_ECHO`, כולל פירוק של כל תו שאינו ASCII (כך נראה ₪, סימני RLM/LRM ועברית).

### בניית שורטקאט הבדיקה ("Spike Echo")

1. Shortcuts → `+` → שם: **Spike Echo**.
2. פעולה **Get Contents of URL**:
   - URL: ה-endpoint למעלה.
   - Method: `POST`.
   - Headers: `Authorization` = `Bearer <spike token>`.
   - Request Body: `JSON`, עם השדות הבאים (כולם מסוג Text):
     - `amount` → Shortcut Input, מאפיין Amount
     - `merchant` → Shortcut Input, מאפיין Merchant
     - `card` → Shortcut Input, מאפיין Card (או השם שמופיע בפועל)
     - `name` → Shortcut Input, מאפיין Name, אם קיים
     - `raw` → Shortcut Input עצמו, בלי מאפיין. זו רשת הביטחון: אם שמות המאפיינים שונים, נראה כאן את כל מה שהגיע.
     - `occurred_at` → Current Date, בפורמט ISO 8601
   - **אם שמות המאפיינים שונים ממה שכתוב כאן, רשום מה ראית ברשימה.** זה בדיוק אחד הממצאים.
3. Shortcuts → Automation → `+` → **Transaction**:
   - Cards: כל הכרטיסים ב-Wallet.
   - Categories / Merchants: הכול.
   - **Run Immediately**, ו-Notify When Run כבוי.
   - Next → בחר את **Spike Echo**.

### מטריצת בדיקות

| # | תרחיש | בוצע | הערות מהשטח |
|---|---|---|---|
| T1 | קנייה בש"ח במסוף פיזי, סוחר עם שם בעברית | | |
| T2 | קנייה בש"ח במסוף פיזי, רשת עם שם באנגלית | | |
| T3 | קנייה באפליקציה או באתר עם Apple Pay | | האם האוטומציה בכלל רצה? |
| T4 | קנייה במט"ח (למשל אתר בדולרים עם Apple Pay) | | אם אפשר |
| T5 | אותה קנייה מהאייפון של בן/בת הזוג | | אם זמין |

בכל בדיקה חשוב לשים לב: האם האוטומציה רצה מיד בזמן ההקשה, או כמה שניות אחר כך? האם הופיעה התראה או משהו על המסך?

### ממצאים (28.09.2026, iOS, אייפון של תומר)

| שאלה | תשובה |
|---|---|
| שמות המאפיינים של Shortcut Input | `Transaction`, `Card or Pass`, `Merchant`, `Amount`, `Name` |
| פורמט `amount` בש"ח | המפרסר קרא את הסכום נכון: ₪167.62 נשמר כ-16762 אגורות. הפורמט הגולמי לא נשמר |
| פורמט `amount` במט"ח | טרם נבדק |
| מה מגיע ב-`merchant` | שם באנגלית, **חתוך ל-20 תווים**: `Super Farm Ben Guryo`. שם בעברית טרם נבדק |
| מה מגיע ב-`card` | שם הכרטיס כפי שמופיע ב-Wallet (`CashCal Pro`), בלי ספרות |
| טריגר על in-app / אונליין | טרם נבדק |
| זמן מהקשה עד התפריט | שניות ספורות |
| שינויים שנדרשו | ראה "לקחים" |

### לקחים מהבנייה

- **הטוקן נשלח בגוף ה-JSON (`token`) ולא בכותרת.** כותרת Authorization שהוזנה ידנית ב-Shortcuts הגיעה ריקה לשרת, בשתי בניות. `capture` מקבל עכשיו את הטוקן מ-`Authorization`, מ-`X-Device-Token` או מ-`body.token`, ומתעלם מרווחים ומ-"Bearer".
- **האוטומציה נבנתה ישירות ב-Automation → Transaction → New Blank Automation**, בלי קיצור נפרד. כך `Shortcut Input` זמין בלי הגדרות קלט. החיסרון: אין קישור iCloud להפצה, וכל משתמש בונה אותה בעצמו (D4).
- **ערכים מ-Get Dictionary Value צריכים Type → Text,** אחרת ה-If מציע רק has any value.
- **כל `Get Dictionary Value` צריך `in: Contents of URL` ידנית,** כי ברירת המחדל היא הפלט של הפעולה שמעליו.
- **▶ בעורך שולח בקשה בלי קנייה.** השרת עונה `missing_merchant`, וזו בדיקה טובה לטוקן. בשגיאת 4xx, ל-Show Notification לא מגיע גוף התשובה.

### המבנה שנבנה בפועל

```
Receive transaction as input
Get contents of …/capture          JSON: merchant, amount, card, name ← Shortcut Input; token
Get Value for status in Contents of URL          (Type: Text)
If status is needs_input
    Get Value transaction_id → Set variable TxId
    Get Value prompt         → Set variable Prompt
    Get Value category_names
    Choose from list (Prompt)
    If Chosen Item contains "New category"
        Ask for Text → Set variable NewCategory
    End If
    Get contents of …/capture/confirm   JSON: token, transaction_id=TxId, category_name=Chosen Item, new_category_name=NewCategory
Otherwise
    If status is not logged → Show notification "FinPace couldn't log this purchase. Add it in the app."   (D2, option 1)
End If
```

## מפתח אחד לבית ושורטקאט משותף (24.10, migration 49)

**הבעיה:** כל אייפון קיבל טוקן אישי (`hl_dev_…`), והאוטומציה נבנתה ישירות ב-Automation. שורטקאט ששותף באיירדרופ רשם הכול על מי שבנה אותו, ולכן כל אחד בנה מאפס.

**המבנה החדש:**
- **מפתח אחד לבית** (`hl_hh_…`), נוצר ב"שורטקאט ומכשירים". יצירה מחדש מחליפה את הקודם. טוקנים אישיים ישנים ממשיכים לעבוד.
- **שורטקאט רגיל בשם FinPace** שמכיל את כל הלוגיקה, עם המפתח בפנים. הוא מקבל Dictionary כקלט ושולח גם `device` = Get Device Details › Device Name, בשתי הבקשות (`/capture` ו-`/capture/confirm`).
- **בכל אייפון** בונים אוטומציית Transaction קטנה, כי את אוטומציות ה-Wallet אי אפשר לשתף: `Dictionary` (merchant, amount, card, name ← Shortcut Input), ואז `Run Shortcut` FinPace עם ה-Dictionary כקלט.
- **אייפון חדש** נוסף ל-`device_tokens` (עם `device_name` ובלי טוקן) בקנייה הראשונה, בלי בעלים. "של מי האייפון הזה?" משייך אותו לבן משפחה, יחד עם הקניות שכבר רשם (`assign_device`, דרך `audit_log`).

```
FinPace (שורטקאט רגיל, משותף באיירדרופ)
Get Device Details: Device Name
Get contents of …/capture          JSON: token=מפתח הבית, device=Device Name,
                                         merchant, amount, card, name ← Shortcut Input (Dictionary)
… (status / needs_input / confirm כמו קודם, ובבקשת confirm גם device=Device Name)

אוטומציה בכל אייפון: Transaction → Run Immediately
Dictionary: merchant, amount, card, name ← Shortcut Input › Merchant, Amount, Card or Pass, Name
Run Shortcut: FinPace (Input: Dictionary)
```

**טרם נבדק באייפון אמיתי:** שה-Dictionary עובר ל-FinPace כקלט ואפשר לקרוא ממנו את השדות, ושלכל אייפון יש Device Name ייחודי (אם שניים מחזירים "iPhone", משנים את שם אחד מהם בהגדרות ← כללי ← אודות).

## הודעה לכל קנייה (29.10, migration 50)

- **כל תשובה של `/capture` ו-`/capture/confirm` היא HTTP 200 עם `status` ו-`message`.** בתשובת 4xx, Shortcuts לא מעביר את הגוף, וזה מה שהשאיר התראה ריקה "FinPace:".
- `message` כתוב בשפה של בעל האייפון, ומוכן להצגה כמו שהוא:
  - `logged` / אחרי `confirm`: `✓ Aroma · ‏25 ₪ ← אוכל בחוץ · נשארו ‏475 ₪` (כמה נשאר כולל העברה מחודש קודם וחיסכון לתשלומים, `capture_left`).
  - `ready`: ▶ בלי קנייה, "FinPace מחובר ✓".
  - `error`: משפט שאומר מה לעשות (מפתח לא תקין, סכום לא נקרא, אין שם מקום ועוד).
- **השורטקאט:** ב-Otherwise הראשי ובסוף ענף `needs_input`: `Get Dictionary Value: message` ← `Show Notification`. במקום ה-If "status is not logged".
- **קלט:** השדות אפשר לשלוח ברמה העליונה (merchant, amount, card, name), או בתוך `wallet` (ה-Dictionary מהאוטומציה, בשורטקאט המשותף).

## השורטקאט נבנה מקוד (29.10)

- `shortcuts/build_finpace.py` כותב את FinPace כקובץ ומחתים אותו (`shortcuts sign --mode anyone`, דורש macOS). הקובץ נשמר ב-`shortcuts/FinPace.shortcut` וב-`apps/mobile/public/FinPace.shortcut`, וממנו כפתור ההורדה במסך "שורטקאט ומכשירים".
- הקובץ לא מכיל מפתח. בהתקנה iOS שואל על מפתח הבית (Import Question על פעולת ה-Text הראשונה), ולכן אותו קובץ משרת כל משק בית.
- `--key … --name "FinPace Test"` בונה עותק עם מפתח בפנים ובלי שאלה, לבדיקה עם `shortcuts run "FinPace Test" --input-path purchase.json` (קובץ JSON עם merchant, amount, card, name).
- **נבדק במק (29.10):** ▶ ← `ready`; קנייה במקום מוכר נרשמה בקטגוריה הנכונה עם `wallet` שהגיע כטקסט JSON; שם המכשיר הגיע. תנאי "contains New category" צריך המרה של Chosen Item לטקסט, אחרת הוא נפתח ריק.
- **עוד לא נבדק באייפון:** תפריט הקטגוריות במקום חדש, ההתראות, והקריאה מאוטומציית Transaction עם Dictionary.

## "המפתח לא תקין" אומר למה (14.12, migration 52)

ההתראה "המפתח לא תקין" כיסתה חמישה מצבים שונים. עכשיו `capture` מחזיר `reason` והודעה לכל אחד:

| `reason` | מה קרה | מה עושים |
|---|---|---|
| `no_key` | השורטקאט שלח מפתח ריק (דילגו על שאלת ההתקנה) | מורידים את השורטקאט שוב, Replace, מדביקים |
| `not_a_key` | הודבק משהו שאין בו `hl_hh_…` | מעתיקים שוב מהאפליקציה |
| `replaced_key` | מפתח תקין שהוחלף באפליקציה. ההודעה מציינת את 4 התווים האחרונים שלו | משווים לסיום שבמסך "שורטקאט ומכשירים", ומתקינים שוב עם המפתח הנוכחי |
| `old_device_token` | אוטומציה ישנה עם טוקן אישי `hl_dev_` שבוטל | מוחקים אותה ב-Automation |
| `device_removed` | המפתח נכון, אבל אייפון בשם הזה בוטל במסך המכשירים | "החזרה" במסך המכשירים (`restore_device`) |

- המפתח נמצא גם אם הודבק עם מרכאות, "Bearer", רווחים, תווים נסתרים או אות ראשונה גדולה (`token.ts`).
- מסך "שורטקאט ומכשירים" ומסך ההגדרה המודרכת מראים את סיום המפתח, כדי להשוות להתראה.
