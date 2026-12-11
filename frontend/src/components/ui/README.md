# 共通UI v1（担当A）

問題追加・編集のデザインを他画面で使うための公開入口。`index.ts` からnamed importする。各実装が専用の `ui.css` を読み込むため、`paired-import.css` や `.paired-import-page` は不要。画面ルート・API・DBには接続しない。

```tsx
import { AutoTextarea, Button, Field, Input, SearchInput, Select } from '../../components/ui';

<Field htmlFor="subject">
  件名
  <Input id="subject" name="subject" value={subject} onChange={event => setSubject(event.target.value)} required />
</Field>
<Field htmlFor="body">
  本文
  <AutoTextarea id="body" value={body} onChange={event => setBody(event.target.value)} rows={3} maxLength={5000} />
</Field>
<SearchInput aria-label="名前で検索" placeholder="名前で検索" value={query} onChange={event => setQuery(event.target.value)} />
<Field as="div">
  受ける級
  <Select label="受ける級" value={grade} onValueChange={setGrade}>
    <option value="">すべての級</option>
    <option value="1">1級</option>
    <option value="2">2級</option>
  </Select>
</Field>
<Button type="submit" variant="primary">保存</Button>
```

例の状態は呼び出し側で定義する。`Select` は表示名と文字列値を分ける。数値・nullへの変換は呼び出し側で行う。

## 公開exportとprops

| export                                                                 | 契約                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button` / `ButtonProps`                                               | HTML button属性・refを継承。variantは`primary` / `secondary` / `plain` / `danger`（削除など取り消せない操作）、既定はsecondary。既定typeはbutton。保存用はtype=submitを明示                                                                                                                    |
| `Input` / `InputProps`                                                 | HTML input属性・refを継承。type・name・value・onChange・required・min/max・aria等を維持。checkbox/radio等に文章欄の寸法は適用しない                                                                                                                                                            |
| `SearchInput` / `SearchInputProps`                                     | Inputと同じ。ただしtypeはsearch固定。aria-labelか対応labelを必ず付ける                                                                                                                                                                                                                         |
| `AutoTextarea` / `AutoTextareaProps`                                   | valueはstring必須、onChange等はHTML textarea属性、ref対応。改行・幅変更・フォント読込に合わせて自動伸縮。rowsで最小の表示行数を指定                                                                                                                                                            |
| `Field` / `FieldProps`                                                 | asはlabel（既定）またはdiv、htmlFor・className等に対応。Select等を囲う場合はas=divにして、Selectのlabelで読み上げ名を渡す                                                                                                                                                                      |
| `Select` / `SelectProps`                                               | label、value:stringまたはnumber、onValueChange:(string)=>void、childrenのoptionが必須。disabled、aria-label、native、title、disabledReason、name、form、searchableに対応。option/optgroupのdisabled、optionのhiddenを維持。通常は候補数に応じたメニュー、native=trueは互換用のネイティブselect |
| `FilterSelect`                                                         | 既存FilterSelectと同じprops。label、value:string、onChange、options、groups、searchLabel、disabled、emptyLabel等。年度グループの表示と検索を再利用                                                                                                                                             |
| `ClassificationPicker`                                                 | fields、subfields、value:{field,subfield}、onChange、disabled、mode。既定mode=filter。mode=editは保存用途だが、検索用文字列からID/nullへの変換は呼び出し側の責務                                                                                                                               |
| `FileInput` / `FileInputProps`                                         | type以外のHTML input属性・refを継承。accept/multiple/disabled、onChange、aria-label等。ボタンと折り返すファイル名を表示。ファイル読取・アップロード・順序は外側                                                                                                                                |
| `Dialog` / `DialogProps`                                               | HTML dialog属性・refを継承。sizeはwide（既定）/content。showModal/close・未保存確認は外側。wideは画面幅から左右1remを空け、高さは内容に合わせ最大画面内                                                                                                                                        |
| `DialogHeader` / `DialogHeaderProps`                                   | titleId、title、onClose必須。closeLabel（既定「ウィンドウを閉じる」）、closeText、closeVariant、closeDisabled（保存中に×を押せなくする）を指定可能。Dialogにはaria-labelledby=titleIdを渡す                                                                                                    |
| `groupFilterYears`、`FilterOption`、`FilterGroup`                      | 年度グループを作る既存ヘルパーと型                                                                                                                                                                                                                                                             |
| `ClassificationField`、`ClassificationSubfield`、`ClassificationValue` | 階層分類の既存の型                                                                                                                                                                                                                                                                             |

`Select` の検索欄は、非表示optionを除いた候補が5件以下なら省略し、6件以上なら表示する。`searchable` で明示的に切り替えられる。年度の `FilterSelect` と分類の検索仕様は従来どおり。

`Select` はHTML selectの全属性を受ける汎用inputではない。nameを指定した場合、部品内部でフォーム値を同期する。disabledの欄・無効な選択肢・選択肢一覧にない値はFormDataへ含めない。form属性による外部formへの関連付けも可能。nameを省略した従来の呼び出しは変わらない。required検証・複数選択等が必要な画面は、独自の隠しinput等を足さずAへ要望を出す。フィルターの「すべて」をそのまま保存APIへ送らない。

`unstyled` は既存画面のCSS・DOMクラスを維持する互換用。B/C/Dの新しい利用では省略する。`Workspace*` と `ExperienceAutoTextarea` の既存入口は内部でこれを使っており、未移行の画面へ基盤デザインを一括適用しない。

## ファイル選択

```tsx
<FileInput
  aria-label="添付画像"
  accept="image/png,image/jpeg"
  multiple
  onChange={(event) => {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = ''; // 同じファイルを再選択したい画面では外側で解除する
    void addFiles(files);
  }}
/>
```

ファイル名は外側がinputを解除する前に取得して表示する。ファイルの内容や一覧の保存はしない。既存のカスタムDnD入口で `className="visually-hidden"` を渡した場合は、ネイティブinputをそのまま返す互換動作がある。

## 年度・分類

`FilterSelect` に `groups={groupFilterYears(years)}` と全件等の `options` を渡す。表示は和暦でもvalueは西暦の文字列を保つ。

`ClassificationPicker` は既存 `ClassificationFilter` と同じ値を扱う。保存欄では現在の `WorkspaceClassificationField` のように、fields/subfields内の実在するIDを検索して親子を同時更新する。mode=filterの全件・未分類等の値をDBへ保存しない。

## 問題の描画・プレビュー

`../question` は別の公開入口。`QuestionPreview`、`QuestionPrompt`、`QuestionAnswerField`、`QuestionFigures`、`QuestionChoiceImages` を公開する。問題プレビューは汎用UIとは別レイヤーで、現在のCandidate/GalleryImageを受け取る表示専用部品。採点・学習履歴を保存しない。

旧 `ImportImageTools.ImportQuestionPreview` は互換入口として残す。既存のprops・デフォルトの選択欄を保つ。新しい `QuestionPreview` は既定で共通Selectを使い、inline=trueで画面内表示にできる。初期の小問・解答はinitialSubNumber/initialLabelで指定する。別問題へ切り替えるときは候補ごとのkeyを与えて入力・解答表示状態を混在させない。

画像の順序は既存のworkspaceImageOrder/firstExamImagesを再利用する。#420の選択肢画像の番号対応を維持する。経験記述の用紙編集・経験記述専用の描画は担当Cの所有のため、ここで独自に置き換えない。

## 検証用ファイル

`frontend/scripts/tests/ui-rollout-a-fixture.tsx` はブラウザー検証用。通常アプリのルートやビルドの入口からは使わない。実APIやDBへ接続しない。複数worktreeで依存関係を共有するとViteのキャッシュが衝突する場合があるため、各自の依存インストールまたは確認用の専用cacheDirを使う。

確認用画面は `npm run dev -- --port 5174 --strictPort` で起動後、`http://localhost:5174/scripts/tests/ui-rollout-a-fixture.html` を開く。表示用の図もその場で生成し、バックエンドやDBへ接続しない。アプリの通常ビルドの入口からは読み込まれない。

## PR #430対応（追加契約）

Selectのtitleは通常時も表示でき、無効時はdisabledReasonを優先する。出題条件のQuizOptionFieldsは共通Selectのnameを使うため、既存readQuizOptions(FormData)の項目名と送信値を保つ。通常のselect以外で年度を選ぶ呼び出し側は、選択中の有効な西暦文字列をQuizOptionFieldsのyearへ渡す。yearを省略した場合は従来のnative select[name="year"]を読む。未選択・候補外・条件読込中は空文字列を渡し、誤った年度の件数を取得しない。
