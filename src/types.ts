export interface Book {
  id: string
  title: string
  color: string
  ratio: string
  pages?: string[] // image URLs, in reading order
  files?: string[] // file names, matching pages
  role: number // 1 viewer, 2 editor, 3 owner
}
export interface Appearance { Name: string; Theme: string; Accent: string; Font: string; Cover: string }
export interface Backup { Destination: string; Method: string; Minutes: number; Last: string }
export interface Settings { Appearance: Appearance; Backup?: Backup }
