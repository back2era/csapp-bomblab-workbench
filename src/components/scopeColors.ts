import type { ScopeColorId } from '../core/types';

export interface ScopeStyle {
  railBg: string;
  textClass: string;
  rowTint: string;
  badgeClass: string;
  dotClass: string;
}

export const SCOPE_STYLES: Record<ScopeColorId, ScopeStyle> = {
  'fn-0': {
    railBg: 'bg-slate-300 dark:bg-slate-600',
    textClass: 'text-slate-800 dark:text-slate-200',
    rowTint: '',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-500',
  },
  'fn-1': {
    railBg: 'bg-violet-500 dark:bg-violet-400',
    textClass: 'text-violet-700 dark:text-violet-300',
    rowTint: 'bg-violet-50/45 dark:bg-violet-950/20',
    badgeClass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    dotClass: 'bg-violet-500',
  },
  'fn-2': {
    railBg: 'bg-teal-500 dark:bg-teal-400',
    textClass: 'text-teal-700 dark:text-teal-300',
    rowTint: 'bg-teal-50/45 dark:bg-teal-950/20',
    badgeClass:
      'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
    dotClass: 'bg-teal-500',
  },
  'fn-3': {
    railBg: 'bg-pink-500 dark:bg-pink-400',
    textClass: 'text-pink-700 dark:text-pink-300',
    rowTint: 'bg-pink-50/45 dark:bg-pink-950/20',
    badgeClass:
      'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800',
    dotClass: 'bg-pink-500',
  },
  'loop-1': {
    railBg: 'bg-blue-500 dark:bg-blue-400',
    textClass: 'text-blue-700 dark:text-blue-300',
    rowTint: 'bg-blue-50/55 dark:bg-blue-950/25',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    dotClass: 'bg-blue-500',
  },
  'loop-2': {
    railBg: 'bg-amber-500 dark:bg-amber-400',
    textClass: 'text-amber-700 dark:text-amber-300',
    rowTint: 'bg-amber-50/65 dark:bg-amber-950/25',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
  'loop-3': {
    railBg: 'bg-emerald-500 dark:bg-emerald-400',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    rowTint: 'bg-emerald-50/60 dark:bg-emerald-950/25',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    dotClass: 'bg-emerald-500',
  },
  'branch-1': {
    railBg: 'bg-sky-500 dark:bg-sky-400',
    textClass: 'text-sky-700 dark:text-sky-300',
    rowTint: 'bg-sky-50/40 dark:bg-sky-950/20',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    dotClass: 'bg-sky-500',
  },
  'branch-2': {
    railBg: 'bg-rose-500 dark:bg-rose-400',
    textClass: 'text-rose-700 dark:text-rose-300',
    rowTint: 'bg-rose-50/40 dark:bg-rose-950/20',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    dotClass: 'bg-rose-500',
  },
};
