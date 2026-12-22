import type { SVGProps } from 'react'

// Lucide's paths (ISC), drawn by hand so the panel carries no icon library.
// Every icon is 24x24 at a 2px stroke, sized by className as the ATS sizes
// its Lucide icons.

type Props = SVGProps<SVGSVGElement>

function make(paths: string[], name: string) {
  const Icon = (props: Props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  )
  Icon.displayName = name
  return Icon
}

export const MoreHorizontal = make(['M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0', 'M20 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0', 'M6 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0'], 'MoreHorizontal')
export const Check = make(['M20 6 9 17l-5-5'], 'Check')
export const Copy = make(['M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2', 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'], 'Copy')
export const ExternalLink = make(['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'], 'ExternalLink')
export const LinkIcon = make(['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'], 'Link')
export const LogOut = make(['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'], 'LogOut')
export const UserIcon = make(['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8'], 'User')
export const CalendarClock = make(['M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5', 'M16 2v4', 'M8 2v4', 'M3 10h5', 'M17.5 17.5 16 16.25V14', 'M22 16a6 6 0 1 1-12 0 6 6 0 0 1 12 0'], 'CalendarClock')
export const LifeBuoy = make(['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20', 'm4.93 4.93 4.24 4.24', 'm14.83 9.17 4.24-4.24', 'm14.83 14.83 4.24 4.24', 'm9.17 14.83-4.24 4.24', 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8'], 'LifeBuoy')
export const Zap = make(['M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z'], 'Zap')
export const Search = make(['m21 21-4.34-4.34', 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16'], 'Search')
export const Sparkles = make(['M9.94 14.53 4 12l5.94-2.53L12.47 4l2.53 5.47L21 12l-6 2.53L12.47 20z', 'M20 3v4', 'M22 5h-4', 'M4 17v2', 'M5 18H3'], 'Sparkles')
export const ArrowUp = make(['m5 12 7-7 7 7', 'M12 19V5'], 'ArrowUp')
export const Users = make(['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M16 3.128a4 4 0 0 1 0 7.744', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8'], 'Users')
export const ChevronDown = make(['m6 9 6 6 6-6'], 'ChevronDown')
export const Plus = make(['M5 12h14', 'M12 5v14'], 'Plus')
export const ListPlus = make(['M11 12H3', 'M16 6H3', 'M16 18H3', 'M18 9v6', 'M21 12h-6'], 'ListPlus')
export const Square = make(['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2'], 'Square')
export const History = make(['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M12 7v5l4 2'], 'History')
export const FileText = make(['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'], 'FileText')
export const MessageSquarePlus = make(['M12 7v6', 'M9 10h6', 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'], 'MessageSquarePlus')
export const Briefcase = make(['M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16', 'M2 8h20v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8', 'M2 13h20'], 'Briefcase')
export const MousePointer = make(['M12.586 12.586 19 19', 'M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z'], 'MousePointer')
export const Send = make(['M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z', 'm21.854 2.147-10.94 10.939'], 'Send')
export const PanelRight = make(['M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M15 3v18'], 'PanelRight')
export const Trash = make(['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M10 11v6', 'M14 11v6'], 'Trash')
export const Linkedin = make(['M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z', 'M2 9h4v12H2z', 'M4 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4'], 'Linkedin')
