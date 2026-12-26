import './globals.css';

export const metadata = {
  title: 'Storm Wings',
  description: 'A jet combat game for the browser. Dogfight above the mountains or lead a fleet battle in space, then upgrade and paint your jets.',
};

export const viewport = {
  themeColor: '#0a131c',
  colorScheme: 'dark',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
