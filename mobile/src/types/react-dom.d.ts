/** Minimalne typy `react-dom` dla portalu list rozwijanych na www (pakiet nie ma @types w projekcie). */
declare module 'react-dom' {
  import type { ReactNode, ReactPortal } from 'react';

  export function createPortal(children: ReactNode, container: Element | DocumentFragment): ReactPortal;
}
