/**
 * Dodawanie i edycja ogłoszenia (GUI.md ekran 17, projekt `formPage()`).
 * `?id=` = edycja. Przy dodawaniu można przekazać wartości startowe:
 * `type` (give|seek|sell|trade), `component_id` albo `device_id`, `title`, `faults` (jedna usterka na linię).
 */
import { useLocalSearchParams } from 'expo-router';

import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

import { useCatalogItem, useListing } from '@/features/market/api';
import { ListingFormView } from '@/features/market/components/ListingFormView';
import { ErrorCard, Loading } from '@/features/market/components/QueryState';
import {
  firstParam,
  idParam,
  isListingType,
  numberToField,
  parseFaultsParam,
  type ListingForm,
} from '@/features/market/logic';
import type { ListingDetail } from '@/features/market/types';
import { DeskSellForm } from '@/desk/screens/SellForm';
import { useWideLayout } from '@/navigation/useWideLayout';

type Params = {
  id?: string;
  type?: string;
  component_id?: string;
  device_id?: string;
  title?: string;
  faults?: string;
};

function formFromListing(l: ListingDetail): ListingForm {
  return {
    type: l.type,
    title: l.title,
    description: l.description ?? '',
    item: l.item ? { kind: l.item.item_type, id: l.item.id, name: l.item.name } : null,
    price: numberToField(l.price),
    latitude: numberToField(l.latitude),
    longitude: numberToField(l.longitude),
  };
}

function EditExisting({ id }: { id: number }) {
  const { settings } = useSettings();
  const listing = useListing(id);
  if (listing.isPending) return <Loading />;
  if (listing.isError) return <ErrorCard error={listing.error} onRetry={() => void listing.refetch()} />;
  const l = listing.data;
  if (l.seller.username !== settings.username) {
    return (
      <Card notice>
        <AppText variant="p">Tylko autor może edytować ogłoszenie.</AppText>
      </Card>
    );
  }
  if (l.sold_at) {
    return (
      <Card notice>
        <AppText variant="p">Sprzedanego ogłoszenia nie można edytować.</AppText>
      </Card>
    );
  }
  return <ListingFormView key={l.id} listingId={l.id} initial={formFromListing(l)} />;
}

function CreateNew({ params }: { params: Params }) {
  const componentId = idParam(params.component_id);
  const deviceId = componentId == null ? idParam(params.device_id) : null;
  const kind = componentId != null ? 'component' : deviceId != null ? 'device' : null;
  const item = useCatalogItem(kind, componentId ?? deviceId);
  const type = firstParam(params.type);

  // Przedmiot z parametru: czekamy na jego nazwę; gdy się nie uda, formularz bez przedmiotu.
  if (kind && item.isPending) return <Loading />;

  const initial: ListingForm = {
    type: isListingType(type) ? type : 'sell',
    title: firstParam(params.title) ?? '',
    description: '',
    item: item.data ? { kind: item.data.kind, id: item.data.id, name: item.data.name } : null,
    price: '',
    latitude: '',
    longitude: '',
  };
  return <ListingFormView listingId={null} initial={initial} initialFaults={parseFaultsParam(params.faults)} />;
}

function PhoneListingEditScreen() {
  const { settings } = useSettings();
  const params = useLocalSearchParams<Params>();
  const id = idParam(params.id);

  return (
    <Screen>
      <Heading title={id == null ? 'Dodaj ogłoszenie' : 'Edytuj ogłoszenie'} />
      {settings.offline ? <OfflineNotice /> : id == null ? <CreateNew params={params} /> : <EditExisting id={id} />}
    </Screen>
  );
}

export default function ListingEditScreen() {
  const params = useLocalSearchParams<Params & { stock?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskSellForm id={num(params.id)} type={params.type} componentId={num(params.component_id)} deviceId={num(params.device_id)} title={params.title} stockId={num(params.stock)} /> : <PhoneListingEditScreen />;
}

function num(v: string | undefined): number | undefined {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}
