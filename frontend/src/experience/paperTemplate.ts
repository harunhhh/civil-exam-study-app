import type { ExperienceFormatDraft } from '../api/experience';
export const emptyDocument = () => ({
  introduction: '',
  overview_title: '',
  overview_instruction: '',
  notice: '',
  question1_title: '',
  question1_instruction: '',
  question2_title: '',
  question2_instruction: '',
});
export function paperTemplate(): ExperienceFormatDraft {
  return {
    title: '',
    grade: '2',
    is_active: false,
    document: {
      introduction:
        '【問題1】\nあなたが経験した土木工事を1つ選び、工事概要を具体的に記述したうえで、次の【設問1】、【設問2】に答えなさい。\nなお、あなたが経験した工事でないことが判明した場合は、失格となります。',
      overview_title: '工事概要',
      overview_instruction:
        'あなたが経験した土木工事に関し、次の事項について明確に記述しなさい。',
      notice: '',
      question1_title: '設問1',
      question1_instruction:
        '工事概要に記述した工事における、労働者の災害防止に向けた「安全管理」の取組に関し、次の事項について具体的に記述しなさい。\nただし、交通誘導員の配置のみに関する記述は除く。',
      question2_title: '設問2',
      question2_instruction:
        '工事概要に記述した工事の「工程管理」に関し、次の事項について具体的に記述しなさい。',
    },
    sections: [
      ...[
        '（1）工事名',
        '（2）工事現場における施工管理上のあなたの立場',
        '（3）工事の内容 ① 発注者名',
        '② 工事場所',
        '③ 工期',
        '④ 主な工種',
        '⑤ 施工量',
      ].map((label) => ({
        group: 'overview' as const,
        label,
        hint: '',
        max_chars: null,
      })),
      {
        group: 'question1',
        label:
          '（1）具体的な現場状況と特に留意した安全管理上の技術的課題と、その課題を解決するために検討した項目',
        hint: '',
        max_chars: null,
      },
      {
        group: 'question1',
        label: '（2）（1）で記述した検討項目の対応処置とその評価',
        hint: '',
        max_chars: null,
      },
      {
        group: 'question2',
        label:
          '（1）施工に際し特に留意した工程管理上の技術的課題と、その課題を解決するために検討した項目',
        hint: '',
        max_chars: null,
      },
      {
        group: 'question2',
        label: '（2）（1）で記述した検討項目の対応処置とその評価',
        hint: '',
        max_chars: null,
      },
    ],
  };
}
