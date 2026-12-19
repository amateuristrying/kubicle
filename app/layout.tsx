import '@fontsource-variable/inter/wght.css'
import '@fontsource/tinos/latin-400.css'
import '@fontsource/tinos/latin-400-italic.css'
import './globals.css'
import './juice.css'
export const metadata = {
  title: 'Kubicle — Your job search, in focus.',
  description: 'Your job search, organised in one place.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
