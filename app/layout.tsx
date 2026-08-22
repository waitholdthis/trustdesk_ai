import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'TrustDesk AI — Security questionnaire response autopilot',
  description:
    'Turn approved security, compliance, and AI-governance evidence into cited questionnaire answers so enterprise deals stop stalling in security review.',
  icons: { icon: '/favicon.svg' },
  openGraph: {
    type: 'website',
    siteName: 'TrustDesk AI',
    title: 'TrustDesk AI — Security questionnaire response autopilot',
    description:
      'Turn approved security, compliance, and AI-governance evidence into cited questionnaire answers so enterprise deals stop stalling in security review.',
  },
}

export const viewport: Viewport = {
  themeColor: '#060812',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
