import { ReactNode } from 'react';
import { Container, Navbar, Button, Breadcrumb } from 'react-bootstrap';

interface LayoutProps {
  children: ReactNode;
  username?: string;
  onLogout?: () => void;
  /** Returns to the main menu */
  onHome?: () => void;
  /** Current screen title, shown as a breadcrumb under the navbar */
  title?: string;
  fluid?: boolean;
}

export function Layout({ children, username, onLogout, onHome, title, fluid }: LayoutProps) {
  return (
    <>
      <Navbar bg="dark" variant="dark" className="mb-3">
        <Container fluid={fluid}>
          <Navbar.Brand
            role={onHome ? 'button' : undefined}
            onClick={onHome}
            style={{ cursor: onHome ? 'pointer' : 'default' }}
          >
            Northwind Maintenance
          </Navbar.Brand>
          {username && onLogout && (
            <Navbar.Text className="ms-auto d-flex align-items-center gap-3">
              {onHome && (
                <Button variant="outline-light" size="sm" onClick={onHome}>
                  Main Menu
                </Button>
              )}
              <span className="text-white-50">
                Signed in as <strong className="text-white">{username}</strong>
              </span>
              <Button variant="outline-light" size="sm" onClick={onLogout}>
                Sign Out
              </Button>
            </Navbar.Text>
          )}
        </Container>
      </Navbar>
      <Container fluid={fluid} className="pb-5">
        {title && onHome && (
          <Breadcrumb className="small">
            <Breadcrumb.Item
              href="#"
              onClick={(e) => {
                e.preventDefault();
                onHome();
              }}
            >
              Main Menu
            </Breadcrumb.Item>
            <Breadcrumb.Item active>{title}</Breadcrumb.Item>
          </Breadcrumb>
        )}
        {children}
      </Container>
    </>
  );
}
