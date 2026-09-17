'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import mermaid from 'mermaid';

interface MermaidProps {
  chart: string;
  className?: string;
}

let renderCount = 0;

/** Value of a colour token from globals.css (Mermaid needs real colours, not var()). */
function token(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** Mermaid colours taken from the site theme (light or dark). */
function themeVariables() {
  const card = token('--card', '#ffffff');
  const foreground = token('--foreground', '#0b1b2e');
  const muted = token('--muted', '#eef1f5');
  const mutedForeground = token('--muted-foreground', '#5c6878');
  const brand = token('--brand', '#d9a62e');
  const border = token('--border', '#dce2ea');
  return {
    background: card,
    fontFamily: 'inherit',
    fontSize: '14px',
    primaryColor: muted,
    primaryBorderColor: brand,
    primaryTextColor: foreground,
    secondaryColor: muted,
    secondaryBorderColor: border,
    secondaryTextColor: foreground,
    tertiaryColor: card,
    tertiaryBorderColor: border,
    tertiaryTextColor: foreground,
    mainBkg: muted,
    nodeBorder: brand,
    nodeTextColor: foreground,
    textColor: foreground,
    lineColor: mutedForeground,
    edgeLabelBackground: card,
    clusterBkg: card,
    clusterBorder: border,
    titleColor: foreground,
  };
}

/** Mermaid diagram drawn in the site colours; redrawn when light/dark mode changes. */
export default function Mermaid({ chart, className }: MermaidProps) {
  const { resolvedTheme } = useTheme();
  const [svg, setSvg] = useState<string>('');

  useEffect(() => {
    let active = true;
    // wait one frame so the new theme's CSS variables are applied
    const frame = requestAnimationFrame(() => {
      mermaid.initialize({
        startOnLoad: false,
        theme: 'base',
        themeVariables: themeVariables(),
        securityLevel: 'strict',
        flowchart: { curve: 'basis', useMaxWidth: true, padding: 12 },
      });
      renderCount += 1;
      mermaid
        .render(`mermaid-${renderCount}`, chart)
        .then(({ svg: rendered }) => active && setSvg(rendered))
        .catch((error) => {
          console.error('Error rendering mermaid chart:', error);
          if (active) setSvg('');
        });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [chart, resolvedTheme]);

  return (
    <div
      className={`mermaid-diagram [&_svg]:mx-auto ${className || ''}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
