import './globals.css';

export const metadata = {
  title: 'Olujna krila',
  description: 'Zračna bitka iznad planina i bitka flota u svemiru.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="hr" className={`h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
