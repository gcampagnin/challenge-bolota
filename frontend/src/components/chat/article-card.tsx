import { ExternalLink, User, Calendar } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ScientificArticle } from '@/types';

interface ArticleCardProps {
  article: ScientificArticle;
}

export function ArticleCard({ article }: ArticleCardProps) {
  const pubMedUrl = `https://pubmed.ncbi.nlm.nih.gov/${article.id}`;

  return (
    <Card className="bg-slate-800/40 border-slate-700/50 hover:border-emerald-600/40 transition-colors">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-slate-200 leading-tight line-clamp-2">
          {article.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        <p className="text-xs text-slate-400 line-clamp-3">
          {article.summary || 'Resumo não disponível.'}
        </p>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          {article.authors.length > 0 && (
            <span className="flex items-center gap-1">
              <User className="w-3 h-3" />
              {article.authors.slice(0, 2).join(', ')}
              {article.authors.length > 2 && ` +${article.authors.length - 2}`}
            </span>
          )}
          {article.publicationDate && (
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {article.publicationDate}
            </span>
          )}
        </div>

        <a
          href={pubMedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
        >
          Ver no PubMed
          <ExternalLink className="w-3 h-3" />
        </a>
      </CardContent>
    </Card>
  );
}
