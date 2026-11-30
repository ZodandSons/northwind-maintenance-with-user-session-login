import { useState } from 'react';
import { Card, Button } from 'react-bootstrap';
import { CustomerSearch } from '../orderEntry/CustomerSearch';
import { CustomerPanel } from '../orderEntry/CustomerPanel';
import { OrderViewModal } from '../orderEntry/OrderViewModal';
import type { Screen } from '../../App';

interface CustomerInquiryProps {
  initialCustomerId?: string;
  onNavigate: (screen: Screen) => void;
}

/** Read-only customer look-up: details, statistics, previous orders, favourite products. */
export function CustomerInquiry({ initialCustomerId, onNavigate }: CustomerInquiryProps) {
  const [customerId, setCustomerId] = useState<string | null>(initialCustomerId ?? null);
  const [viewOrderId, setViewOrderId] = useState<number | null>(null);

  return (
    <>
      <Card className="mb-3">
        <Card.Body>
          <CustomerSearch onSelect={setCustomerId} autoFocus />
        </Card.Body>
      </Card>

      {customerId ? (
        <CustomerPanel
          key={customerId}
          customerId={customerId}
          onViewOrder={setViewOrderId}
          actions={
            <>
              <Button size="sm" variant="outline-secondary" onClick={() => onNavigate({ kind: 'table', key: 'customers' })}>
                Customer Maintenance
              </Button>
              <Button size="sm" variant="success" onClick={() => onNavigate({ kind: 'orderEntry', customerId })}>
                New Order
              </Button>
            </>
          }
        />
      ) : (
        <p className="text-muted text-center py-5">Search for a customer to see their details and order history.</p>
      )}

      <OrderViewModal orderId={viewOrderId} onClose={() => setViewOrderId(null)} />
    </>
  );
}
