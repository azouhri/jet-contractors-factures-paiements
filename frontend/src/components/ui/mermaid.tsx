'use client';

import { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';

interface MermaidProps {
  chart: string;
  className?: string;
}

export default function Mermaid({ chart, className }: MermaidProps) {
  const [svg, setSvg] = useState<string>('');
  const [id] = useState<string>(
    `mermaid-${Math.random().toString(36).substring(2, 11)}`
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mermaid.initialize({
      startOnLoad: false,
      theme: document.documentElement.classList.contains('dark')
        ? 'dark'
        : 'default',
      securityLevel: 'loose',
      fontFamily: 'inherit',
      fontSize: 14,
      flowchart: {
        curve: 'basis',
        useMaxWidth: true,
      },
    });
  }, []);

  useEffect(() => {
    const renderChart = async () => {
      if (containerRef.current) {
        try {
          const { svg } = await mermaid.render(id, chart);
          setSvg(svg);
        } catch (error) {
          console.error('Error rendering mermaid chart:', error);
          setSvg(
            `<pre class="text-red-500">Error rendering chart: ${error}</pre>`
          );
        }
      }
    };

    renderChart();
  }, [chart, id]);

  // Handle theme changes
  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (
          mutation.type === 'attributes' &&
          mutation.attributeName === 'class' &&
          document.documentElement.classList.contains('dark') !==
            mermaid.mermaidAPI.getConfig().theme?.includes('dark')
        ) {
          mermaid.initialize({
            theme: document.documentElement.classList.contains('dark')
              ? 'dark'
              : 'default',
          });

          // Re-render with the new theme
          mermaid
            .render(id, chart)
            .then(({ svg }) => {
              setSvg(svg);
            })
            .catch(console.error);
        }
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => observer.disconnect();
  }, [chart, id]);

  return (
    <div
      ref={containerRef}
      className={className}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
