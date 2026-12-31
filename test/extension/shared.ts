// Fields this extension adds to the data formats of the core. Both the server and the pages import this file
declare module '../../shared/types.ts' {
  interface MoreUser { motto: string | null }
  interface MoreGuest { mottos: number }
  interface Changes { motto: { uid: number; was: string; is: string } }
}
export interface Motto { motto: string; at: number }
