import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installDialogBackdropClose } from './components/ui/dialogBackdropClose';
import { loadEmailSuffix } from './registrationEmail';
import './styles/theme.css';
import './styles/global.css';

installDialogBackdropClose();

const root = document.getElementById('root');
if (!root) throw new Error('画面の描画先が見つかりません。');
// メール欄のドメインを読んでから描く（欄にドメインが入っていない瞬間を作らない）
void loadEmailSuffix().finally(() =>
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
