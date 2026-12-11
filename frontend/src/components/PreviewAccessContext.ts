import type { CurrentUser } from '../api/client';
import { createContext, useContext } from 'react';
export const PreviewAccessContext = createContext({
  isAdmin: false,
  currentUser: null as CurrentUser | null,
  onAdmin: () => {},
});
export const usePreviewAccess = () => useContext(PreviewAccessContext);
