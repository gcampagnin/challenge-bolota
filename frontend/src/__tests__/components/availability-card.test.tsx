import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AvailabilityCard } from '@/components/chat/availability-card';
import type { AvailabilityInfo } from '@/types';

describe('AvailabilityCard', () => {
  it('renders available product with price and stock', () => {
    const availability: AvailabilityInfo = {
      found: true,
      available: true,
      product: {
        productId: 'prod-1',
        name: 'Amoxicilina 500mg',
        price: 89.90,
        stock: 42,
        lastUpdated: '2024-01-15T10:00:00Z',
      },
      message: 'Produto disponível em estoque.',
    };

    render(<AvailabilityCard availability={availability} />);

    expect(screen.getByText('Informações de Estoque')).toBeInTheDocument();
    expect(screen.getByText('Produto disponível em estoque.')).toBeInTheDocument();
    expect(screen.getByText('R$ 89,90')).toBeInTheDocument();
    expect(screen.getByText('42 unidades')).toBeInTheDocument();
  });

  it('renders unavailable product message', () => {
    const availability: AvailabilityInfo = {
      found: true,
      available: false,
      product: {
        productId: 'prod-2',
        name: 'Meloxicam 15mg',
        price: 65.00,
        stock: 0,
        lastUpdated: '2024-01-15T10:00:00Z',
      },
      message: 'Produto encontrado, porém indisponível no momento.',
    };

    render(<AvailabilityCard availability={availability} />);

    expect(screen.getByText('Produto encontrado, porém indisponível no momento.')).toBeInTheDocument();
    // Price/stock section should not be shown for unavailable items
    expect(screen.queryByText('R$ 65,00')).not.toBeInTheDocument();
  });

  it('renders not found message', () => {
    const availability: AvailabilityInfo = {
      found: false,
      available: false,
      message: 'Produto "XYZ" não encontrado no estoque.',
    };

    render(<AvailabilityCard availability={availability} />);

    expect(screen.getByText('Produto "XYZ" não encontrado no estoque.')).toBeInTheDocument();
  });

  it('renders regulatory alert when provided', () => {
    const availability: AvailabilityInfo = {
      found: true,
      available: true,
      product: {
        productId: 'prod-1',
        name: 'Amoxicilina 500mg',
        price: 45.90,
        stock: 150,
        lastUpdated: '2024-01-15T10:00:00Z',
      },
      message: 'Produto disponível.',
    };

    render(
      <AvailabilityCard
        availability={availability}
        alert="Uso somente com prescrição veterinária."
      />
    );

    expect(screen.getByText('Uso somente com prescrição veterinária.')).toBeInTheDocument();
  });
});
