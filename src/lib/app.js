import { createContext, useContext } from 'react';

export const AppCtx = createContext({ signature: 'by: efcsys' });
export const useApp = () => useContext(AppCtx);
