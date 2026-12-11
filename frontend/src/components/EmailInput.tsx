import type { ComponentProps } from 'react';
import { emailSuffix } from '../registrationEmail';
import { collapseDuplicateSuffix, pastedEmail } from './emailInputModel';

/** React が管理している入力欄の値を書き換えて、onChange を動かす */
function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export default function EmailInput({
  onFocus,
  onChange,
  onPaste,
  autoCapitalize = 'none',
  autoCorrect = 'off',
  spellCheck = false,
  ...props
}: ComponentProps<'input'>) {
  return (
    <input
      autoCapitalize={autoCapitalize}
      autoCorrect={autoCorrect}
      spellCheck={spellCheck}
      {...props}
      type="text"
      inputMode="email"
      onFocus={(event) => {
        if (emailSuffix() && event.currentTarget.value === emailSuffix()) {
          event.currentTarget.setSelectionRange(0, 0);
        }
        onFocus?.(event);
      }}
      onPaste={(event) => {
        onPaste?.(event);
        if (event.defaultPrevented) return;
        // メールアドレス全体を貼ったら、入っているドメインと重ならないよう置き換える
        const next = pastedEmail(event.clipboardData.getData('text'));
        if (next === null) return;
        event.preventDefault();
        setInputValue(event.currentTarget, next);
      }}
      onChange={(event) => {
        // 入力の途中でドメインが重なったら 1 つにする
        const fixed = collapseDuplicateSuffix(event.currentTarget.value);
        if (fixed !== event.currentTarget.value)
          event.currentTarget.value = fixed;
        onChange?.(event);
      }}
    />
  );
}
