import { FileText, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { ArticleCard } from './article-card';
import { Button } from '@/components/ui/button';
import type { ScientificArticle } from '@/types';

interface ArticlesPanelProps {
  articles: ScientificArticle[];
}

export function ArticlesPanel({ articles }: ArticlesPanelProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (articles.length === 0) {
    return null;
  }

  return (
    <div className="mt-4">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full justify-between text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 mb-2"
      >
        <span className="flex items-center gap-2">
          <FileText className="w-4 h-4" />
          Artigos Científicos ({articles.length})
        </span>
        {isExpanded ? (
          <ChevronUp className="w-4 h-4" />
        ) : (
          <ChevronDown className="w-4 h-4" />
        )}
      </Button>

      {isExpanded && (
        <div className="grid gap-3 sm:grid-cols-2 animate-in slide-in-from-top-2 duration-200">
          {articles.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      )}
    </div>
  );
}
