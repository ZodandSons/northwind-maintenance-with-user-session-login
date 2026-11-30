import { useEffect, useState } from 'react';
import { Card, Row, Col, Badge } from 'react-bootstrap';
import { TableMeta } from '../types/meta';
import { getCounts } from '../api/tableApi';
import type { Screen } from '../App';

interface MainMenuProps {
  username: string;
  tables: TableMeta[];
  onNavigate: (screen: Screen) => void;
}

interface MenuTileProps {
  icon: string;
  title: string;
  description: string;
  badge?: string;
  variant?: 'primary' | 'default';
  onClick: () => void;
}

function MenuTile({ icon, title, description, badge, variant = 'default', onClick }: MenuTileProps) {
  const primary = variant === 'primary';
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}
      className={`h-100 shadow-sm menu-tile ${primary ? 'border-primary' : ''}`}
      style={{ cursor: 'pointer' }}
    >
      <Card.Body className="d-flex gap-3 align-items-start">
        <div style={{ fontSize: primary ? '2rem' : '1.5rem', lineHeight: 1 }} aria-hidden>
          {icon}
        </div>
        <div className="flex-grow-1">
          <div className="d-flex justify-content-between align-items-start gap-2">
            <Card.Title as="h6" className={`mb-1 ${primary ? 'text-primary fs-5' : ''}`}>
              {title}
            </Card.Title>
            {badge !== undefined && (
              <Badge bg="light" text="dark" className="border">
                {badge}
              </Badge>
            )}
          </div>
          <Card.Text className="text-muted small mb-0">{description}</Card.Text>
        </div>
      </Card.Body>
    </Card>
  );
}

const GROUP_ORDER = ['Sales', 'Products', 'Employees & Territories', 'Administration'];

export function MainMenu({ username, tables, onNavigate }: MainMenuProps) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    getCounts()
      .then(setCounts)
      .catch(() => setCounts(null)); // counts are decorative; ignore failures
  }, []);

  const groups = GROUP_ORDER.map((g) => ({ name: g, tables: tables.filter((t) => t.group === g) })).filter(
    (g) => g.tables.length
  );

  return (
    <>
      <style>{`.menu-tile { transition: transform .08s ease, box-shadow .08s ease; }
               .menu-tile:hover, .menu-tile:focus { transform: translateY(-2px); box-shadow: 0 .5rem 1rem rgba(0,0,0,.12) !important; outline: none; }`}</style>

      <div className="mb-4">
        <h4 className="mb-1">Main Menu</h4>
        <div className="text-muted">Welcome, {username}. Choose an option below.</div>
      </div>

      <h6 className="text-uppercase text-muted small fw-bold mb-2">Customer Service</h6>
      <Row xs={1} md={3} className="g-3 mb-4">
        <Col>
          <MenuTile
            variant="primary"
            icon="🛒"
            title="Order Entry"
            description="Enter a new customer order: look up the customer, review previous orders, find products and add order lines."
            onClick={() => onNavigate({ kind: 'orderEntry' })}
          />
        </Col>
        <Col>
          <MenuTile
            variant="primary"
            icon="🔎"
            title="Customer Inquiry"
            description="Look up a customer's details, sales statistics, previous orders and most-ordered products."
            onClick={() => onNavigate({ kind: 'customerInquiry' })}
          />
        </Col>
        <Col>
          <MenuTile
            variant="primary"
            icon="📦"
            title="Product Inquiry"
            description="Search the catalogue by name, supplier or category. Check prices, stock levels and sales history."
            onClick={() => onNavigate({ kind: 'productInquiry' })}
          />
        </Col>
      </Row>

      {groups.map((group) => (
        <div key={group.name} className="mb-4">
          <h6 className="text-uppercase text-muted small fw-bold mb-2">{group.name} Maintenance</h6>
          <Row xs={1} sm={2} lg={3} xl={4} className="g-3">
            {group.tables.map((t) => (
              <Col key={t.key}>
                <MenuTile
                  icon={t.icon}
                  title={t.label}
                  description={t.description}
                  badge={counts && counts[t.key] !== undefined ? counts[t.key].toLocaleString() : undefined}
                  onClick={() => onNavigate({ kind: 'table', key: t.key })}
                />
              </Col>
            ))}
          </Row>
        </div>
      ))}
    </>
  );
}
