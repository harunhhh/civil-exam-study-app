import { useState } from 'react';

// 問題・解答の図（表・グラフなど）を登録した順に並べる。図1 などの名前があれば下に出す
export type Figure = { label: string | null; url: string };

export default function FigureList({
  figures,
  alt,
  hideCaption = false,
}: {
  figures: Figure[] | undefined;
  alt: string;
  hideCaption?: boolean;
}) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  if (!figures?.length) return null;
  return (
    <>
      {figures.map((figure, index) => {
        const fallbackLabel =
          figure.label ?? `${alt}${figures.length > 1 ? index + 1 : ''}`;
        return (
          <figure key={figure.url}>
            {failedUrls[figure.url] ? (
              <p className="chart-footnote" role="status">
                {fallbackLabel}を表示できません（画像ファイルが見つかりません）
              </p>
            ) : (
              <img
                className="question-image-preview"
                src={figure.url}
                alt={fallbackLabel}
                onError={() =>
                  setFailedUrls((prev) => ({ ...prev, [figure.url]: true }))
                }
              />
            )}
            {!hideCaption && figure.label && (
              <figcaption>{figure.label}</figcaption>
            )}
          </figure>
        );
      })}
    </>
  );
}
