'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Search,
  FileText,
  Film,
  Mic,
  Scissors,
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  ChevronDown,
  ArrowRight,
  Play,
  Layers,
  Workflow,
  Smartphone,
} from 'lucide-react';

const FEATURES = [
  {
    icon: Search,
    title: 'Brave Research & Idea Scoring',
    desc: 'Runs 5 targeted queries, filters prompt injections, compiles HTTPS sources, and scores 4 video ideas across 6 deterministic weights.',
  },
  {
    icon: FileText,
    title: 'Claude & OpenAI Script Studio',
    desc: 'Generates structured hooks, sections, scene beats [S1..Sn], engagement moments, and human fact-check notes at 150 WPM.',
  },
  {
    icon: Film,
    title: 'Scene-by-Scene Storyboards',
    desc: 'Maps every narration beat to camera direction, on-screen text, transitions, asset prompts, and licensing checks.',
  },
  {
    icon: Mic,
    title: 'Voiceover, FFmpeg & Shorts',
    desc: 'Generate TTS audio, render 16:9 / 9:16 / 1:1 MP4s with FFmpeg or cloud renderers, and repurpose up to 3 vertical Shorts.',
  },
  {
    icon: ShieldCheck,
    title: '14-Point Quality & Approval Gate',
    desc: 'Validates restricted topics, numeric claims, title policies, tags, and enforces explicit human publishing approval.',
  },
  {
    icon: UploadCloud,
    title: 'YouTube Data API v3 Publishing',
    desc: 'Resumable OAuth 2.0 uploads with thumbnails, tags, scheduling, and real YouTube Analytics integration.',
  },
];

const WORKFLOW_STEPS = [
  '1. Video Request & Guardrails',
  '2. Brave Web & Competitor Research',
  '3. 6-Dimension Idea Scoring',
  '4. Content Strategy Brief',
  '5. Scene-Beat Narration Script',
  '6. Visual Storyboard & Asset Plan',
  '7. Voiceover & Media Generation',
  '8. FFmpeg Timeline Rendering',
  '9. Thumbnails, SEO & Shorts',
  '10. SRT / VTT Subtitles',
  '11. 14-Check Quality & Human Approval',
  '12. YouTube OAuth Publishing',
];

const PLANS = [
  {
    name: 'FREE',
    price: '$0',
    desc: 'Explore WF-13 topic discovery and draft script generation.',
    features: ['1 YouTube channel', 'Basic research & ideas', 'Draft scripts', 'Draft-only workflow'],
  },
  {
    name: 'STARTER',
    price: '$29',
    desc: 'For solo creators building consistent weekly uploads.',
    features: ['Multiple channels', 'Scripts & storyboards', 'SEO & thumbnail concepts', 'Up to 3 Shorts per video'],
  },
  {
    name: 'PRO',
    price: '$79',
    desc: 'Full media production, TTS, FFmpeg rendering, and scheduling.',
    popular: true,
    features: ['Image & video generation', 'AI voiceover studio', 'FFmpeg / Cloud rendering', 'YouTube scheduled publishing'],
  },
  {
    name: 'BUSINESS',
    price: '$199',
    desc: 'High-volume automation teams and multi-channel networks.',
    features: ['Unlimited channel presets', 'n8n webhook orchestration', 'Priority render queues', 'Team approvals & audit logs'],
  },
];

const FAQS = [
  {
    q: 'Does JesStudio publish videos automatically without review?',
    a: 'No. Following WF-13 safety rules, nothing is ever published to YouTube automatically. Final public or scheduled publishing always requires explicit human PUBLISHING_APPROVAL after a rendered video is verified.',
  },
  {
    q: 'Can I connect my existing n8n instance with WF-13?',
    a: 'Yes. You can execute WF-13 natively inside the platform or dispatch jobs to your n8n webhook via the built-in workflow adapter layer and monitor execution status.',
  },
  {
    q: 'What happens if an AI, media, or FFmpeg provider is not configured yet?',
    a: 'The platform never fakes generated media or analytics. Unconfigured integrations clearly show NOT CONNECTED with guided setup instructions, while preserving prompts, scripts, and production packages.',
  },
  {
    q: 'How are video ideas scored?',
    a: 'Ideas are scored deterministically from six weighted dimensions: Audience Relevance (25%), Topic Relevance (20%), Search Intent Alignment (20%), Channel Fit (15%), Originality Potential (10%), and Production Feasibility (10%).',
  },
];

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#080B14] text-[#F8FAFC]">
      {/* Navbar */}
      <header className="sticky top-0 z-40 glass-card border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center font-bold text-white text-sm">
              JS
            </div>
            <div>
              <span className="font-semibold text-white tracking-tight">JesStudio</span>
              <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/30 text-violet-300">
                WF-13 SaaS
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#workflow" className="hover:text-white transition">Workflow</a>
            <a href="#integrations" className="hover:text-white transition">Integrations</a>
            <a href="#pricing" className="hover:text-white transition">Pricing</a>
            <a href="#faq" className="hover:text-white transition">FAQ</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link href="/login" className="btn-glass px-4 py-2 rounded-xl text-sm font-medium">
              Log in
            </Link>
            <Link href="/register" className="btn-gradient px-4 py-2 rounded-xl text-sm">
              Sign up
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-20">
        <div className="text-center max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-card text-xs text-cyan-300 mb-6"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            Powered by WF-13 | AI YouTube Video Automation System
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 }}
            className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.12]"
          >
            Automate Your Entire YouTube Content Creation Process With AI
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="mt-5 text-base sm:text-lg text-slate-300/85 max-w-2xl mx-auto leading-relaxed"
          >
            Research topics, write scripts, generate videos, create thumbnails, and publish content through one intelligent automation platform.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.18 }}
            className="mt-8 flex flex-wrap items-center justify-center gap-4"
          >
            <Link
              href="/register"
              className="btn-gradient px-7 py-3.5 rounded-xl text-sm sm:text-base flex items-center gap-2"
            >
              Start Creating Videos
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="#features"
              className="btn-glass px-7 py-3.5 rounded-xl text-sm sm:text-base font-medium flex items-center gap-2"
            >
              <Play className="w-4 h-4 text-cyan-400" />
              Explore Features
            </a>
          </motion.div>
        </div>

        {/* Animated Product Dashboard Preview */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.25 }}
          className="mt-14 glass-card-elevated rounded-3xl p-4 sm:p-6 border border-white/15"
        >
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-rose-500/70" />
              <span className="w-3 h-3 rounded-full bg-amber-500/70" />
              <span className="w-3 h-3 rounded-full bg-emerald-500/70" />
              <span className="ml-3 text-xs text-slate-400 font-mono">
                wf13-pipeline — production-workspace
              </span>
            </div>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              12-Step Production Engine
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Brave Research</p>
              <p className="text-xl font-bold text-white mt-1">5 Query Angles</p>
              <p className="text-[11px] text-cyan-300 mt-2">HTTPS Sources + Injection Guard</p>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Idea Scoring</p>
              <p className="text-xl font-bold text-white mt-1">6 Weighted Dims</p>
              <p className="text-[11px] text-violet-300 mt-2">Evidence-backed 0–100 score</p>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Media & FFmpeg</p>
              <p className="text-xl font-bold text-white mt-1">16:9 • 9:16 • 1:1</p>
              <p className="text-[11px] text-emerald-300 mt-2">Voiceover + Subtitles + Shorts</p>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Approval & Publish</p>
              <p className="text-xl font-bold text-white mt-1">14 Quality Checks</p>
              <p className="text-[11px] text-amber-300 mt-2">Explicit OAuth Upload Gate</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'Topic Intake', icon: Layers },
              { label: 'Web Research', icon: Search },
              { label: 'Claude Script', icon: FileText },
              { label: 'Storyboard', icon: Film },
              { label: 'Shorts 9:16', icon: Smartphone },
              { label: 'n8n + YouTube', icon: Workflow },
            ].map((stage) => {
              const Icon = stage.icon;
              return (
                <div
                  key={stage.label}
                  className="bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2.5 flex items-center gap-2 text-xs text-slate-200"
                >
                  <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">{stage.label}</span>
                </div>
              );
            })}
          </div>
        </motion.div>
      </section>

      {/* Features */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-t border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl font-bold text-white">End-to-End YouTube Automation</h2>
          <p className="text-slate-300/80 mt-2 text-sm sm:text-base">
            Every node from WF-13 engineered into a modular, fault-tolerant SaaS workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="glass-card rounded-2xl p-6 hover:border-violet-500/40 transition">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-violet-500/25 to-cyan-500/20 border border-white/15 flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5 text-cyan-300" />
                </div>
                <h3 className="text-lg font-semibold text-white">{f.title}</h3>
                <p className="text-sm text-slate-300/80 mt-2 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works & 12-Step Workflow */}
      <section id="workflow" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-t border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl font-bold text-white">How WF-13 Works</h2>
          <p className="text-slate-300/80 mt-2 text-sm sm:text-base">
            Preserve completed stages on any failure, validate quality deterministically, and keep human approval in control.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {WORKFLOW_STEPS.map((step) => (
            <div key={step} className="glass-card rounded-xl px-4 py-3.5 flex items-center gap-3">
              <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0" />
              <span className="text-sm text-slate-100 font-medium">{step}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Supported Integrations */}
      <section id="integrations" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 border-t border-white/10">
        <div className="glass-card rounded-3xl p-8 text-center">
          <h2 className="text-2xl font-bold text-white">Pluggable AI, Media & Cloud Architecture</h2>
          <p className="text-sm text-slate-300/80 mt-2 max-w-2xl mx-auto">
            Connect your own keys with encrypted server-side storage. Unconnected providers cleanly display NOT CONNECTED without fake outputs.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {[
              'Anthropic Claude',
              'OpenAI GPT / DALL-E / TTS',
              'Brave Search API',
              'YouTube Data API v3',
              'Google OAuth 2.0',
              'n8n Webhooks',
              'FFmpeg Local & Cloud Render',
              'ElevenLabs TTS',
              'Supabase & PostgreSQL',
              'Gmail / SMTP',
            ].map((item) => (
              <span
                key={item}
                className="px-4 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-medium text-slate-200"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-t border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl font-bold text-white">Simple SaaS Plans</h2>
          <p className="text-slate-300/80 mt-2 text-sm">
            Billing integration ready for Stripe & Razorpay. Paid entitlements remain inactive until billing is configured.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`glass-card rounded-2xl p-6 flex flex-col justify-between ${
                plan.popular ? 'border-violet-500/50 bg-violet-500/[0.08]' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wider text-cyan-300">
                    {plan.name}
                  </span>
                  {plan.popular && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500 text-white font-semibold">
                      POPULAR
                    </span>
                  )}
                </div>
                <p className="text-3xl font-bold text-white mt-3">
                  {plan.price}
                  <span className="text-xs font-normal text-slate-400">/mo</span>
                </p>
                <p className="text-xs text-slate-300/80 mt-2">{plan.desc}</p>
                <ul className="mt-5 space-y-2.5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="text-xs text-slate-200 flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      {feat}
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href="/register"
                className={`mt-6 text-center py-2.5 rounded-xl text-xs font-semibold ${
                  plan.popular ? 'btn-gradient' : 'btn-glass'
                }`}
              >
                Get Started
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-20 border-t border-white/10">
        <h2 className="text-3xl font-bold text-white text-center mb-10">
          Frequently Asked Questions
        </h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="glass-card rounded-2xl overflow-hidden">
              <button
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4"
              >
                <span className="text-sm font-medium text-white">{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    openFaq === idx ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <div className="px-5 pb-4 text-xs sm:text-sm text-slate-300/85 leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-xs text-slate-400">
        JesStudio — Built on WF-13 | AI YouTube Video Automation System
      </footer>
    </div>
  );
}
