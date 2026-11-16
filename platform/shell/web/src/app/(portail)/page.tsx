import { PortalHome } from '../../portail/portal-home';
import { portalCatalogue } from '../../portail/catalogue';

export default function HomePage() {
  return <PortalHome entries={portalCatalogue()} />;
}
