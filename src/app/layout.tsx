import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'JesStudio | WF-13 AI YouTube Video Automation Platform',
  description:
    'JesStudio automates your entire YouTube content creation process with AI — research, scripts, storyboards, voiceovers, FFmpeg rendering, Shorts, approvals, and YouTube publishing.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#080B14] text-[#F8FAFC] antialiased selection:bg-violet-500/30 selection:text-white">
        <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-violet-600/15 blur-[130px]" />
          <div className="absolute top-1/3 -right-40 h-[480px] w-[480px] rounded-full bg-cyan-500/12 blur-[130px]" />
          <div className="absolute bottom-0 left-1/3 h-[420px] w-[420px] rounded-full bg-indigo-600/10 blur-[140px]" />
        </div>
        {children}
      </body>
    </html>
  );
}
