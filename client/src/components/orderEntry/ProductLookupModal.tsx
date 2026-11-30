import { Modal, Button } from 'react-bootstrap';
import { ProductInfo } from '../../types/orderEntry';
import { ProductSearch } from './ProductSearch';

interface ProductLookupModalProps {
  show: boolean;
  addedIds: Set<number>;
  onAdd: (product: ProductInfo) => void;
  onClose: () => void;
}

/** Product lookup used from the Order Entry panel. Stays open so several products can be added. */
export function ProductLookupModal({ show, addedIds, onAdd, onClose }: ProductLookupModalProps) {
  return (
    <Modal show={show} onHide={onClose} size="xl" centered scrollable>
      <Modal.Header closeButton>
        <Modal.Title>Product Lookup</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {show && <ProductSearch onAdd={onAdd} addedIds={addedIds} autoFocus />}
      </Modal.Body>
      <Modal.Footer className="justify-content-between">
        <small className="text-muted">
          {addedIds.size} product{addedIds.size === 1 ? '' : 's'} on this order. Clicking “+1” on a product already
          on the order adds one more unit.
        </small>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
