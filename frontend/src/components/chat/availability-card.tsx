import { Package, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { formatCurrency } from '@/lib/utils';
import type { AvailabilityInfo } from '@/types';

interface AvailabilityCardProps {
  availability: AvailabilityInfo;
  alert?: string;
}

export function AvailabilityCard({ availability, alert }: AvailabilityCardProps) {
  const { found, available, product, message } = availability;

  const getStatusIcon = () => {
    if (!found) return <XCircle className="w-5 h-5 text-red-400" />;
    if (!available) return <AlertTriangle className="w-5 h-5 text-yellow-400" />;
    return <CheckCircle className="w-5 h-5 text-emerald-400" />;
  };

  const getStatusBg = () => {
    if (!found) return 'bg-red-950/30 border-red-800/40';
    if (!available) return 'bg-yellow-950/30 border-yellow-800/40';
    return 'bg-emerald-950/30 border-emerald-800/40';
  };

  return (
    <Card className={`mt-4 ${getStatusBg()}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-slate-200 flex items-center gap-2">
          <Package className="w-4 h-4" />
          Informações de Estoque
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          {getStatusIcon()}
          <div className="flex-1">
            <p className="text-sm text-slate-300">{message}</p>

            {found && available && product && (
              <div className="mt-3 grid grid-cols-2 gap-4 p-3 bg-slate-800/50 rounded-lg">
                <div>
                  <p className="text-xs text-slate-500 uppercase tracking-wider">
                    Preço
                  </p>
                  <p className="text-lg font-bold text-emerald-400">
                    {formatCurrency(product.price)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 uppercase tracking-wider">
                    Estoque
                  </p>
                  <p className="text-lg font-bold text-slate-200">
                    {product.stock} unidades
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {alert && (
          <Alert variant="warning" className="bg-yellow-950/30 border-yellow-600/30">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="font-medium">
              {alert}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
