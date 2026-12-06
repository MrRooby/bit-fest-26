/**
 * Instrukcja z projektu (`guideDetail()`, GUI.md ekran 11): tytuł, autor, zdjęcia z podpisem,
 * potrzebne komponenty z „mam / brakuje” i „Kto ma” dla braków, treść Markdown.
 * Edycja i usuwanie tylko dla autora (backend zwraca 403 innym).
 * W trybie offline treść pochodzi z pobranej paczki instrukcji (bez autora, zdjęć i „mam / brakuje”).
 */
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { imageUri } from '@/api/images';
import { useApi } from '@/api/useApi';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { Tag } from '@/ui/Tag';
import { useToast } from '@/ui/Toast';

import { useInstruction, useInstructionMissing, useInvalidateCatalog } from '@/features/catalog/api';
import { Actions, LinkLine, Section } from '@/features/catalog/components/DetailParts';
import { HeroImages } from '@/features/catalog/components/HeroImages';
import { MarkdownView } from '@/features/catalog/components/MarkdownView';
import { ErrorCard, Loading, NotFoundScreen } from '@/features/catalog/components/StateViews';
import { formatPrice, LISTING_TYPE_LABELS, routeId, sameUser } from '@/features/catalog/logic';
import type { MissingComponent } from '@/features/catalog/types';
import { usePackageReady } from '@/features/offline/api';
import { OfflineDataScreen, ServerOnlyNote } from '@/features/offline/OfflineDataNotice';
import { DeskInstruction } from '@/desk/screens/Instruction';
import { useWideLayout } from '@/navigation/useWideLayout';

function MissingDetails({ item }: { item: MissingComponent }) {
  const router = useRouter();
  const t = useT();
  const { colors } = useAppTheme();
  if (item.holders.length === 0 && item.listings.length === 0) {
    return (
      <AppText variant="small" style={styles.missing}>
        Nikt jeszcze nie oferuje tej części.
      </AppText>
    );
  }
  return (
    <View style={styles.missing}>
      {item.holders.map((h) => (
        <AppText key={`h-${h.username}-${h.device?.id ?? 0}`} raw variant="small" style={styles.missingLine}>
          {`${h.username} · ${h.quantity} ${t('szt.')}${h.device ? ` · ${h.device.manufacturer} ${h.device.model}` : ''}`}
        </AppText>
      ))}
      {item.listings.map((l) => (
        <Pressable key={`l-${l.id}`} accessibilityRole="link" onPress={() => router.push(`/listing/${l.id}`)}>
          <AppText raw variant="small" color={colors.accent} style={styles.missingLine}>
            {`${t(LISTING_TYPE_LABELS[l.type])}: ${l.title} · ${l.username}${l.type === 'sell' ? ` · ${formatPrice(l.price)}` : ''}`}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

function PhoneInstructionScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = routeId(params.id);
  const router = useRouter();
  const api = useApi();
  const toast = useToast();
  const t = useT();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const instruction = useInstruction(id);
  const missing = useInstructionMissing(id);
  const ready = usePackageReady('instructions');
  const invalidate = useInvalidateCatalog();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutation({
    mutationFn: () => api<void>(`/api/instructions/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await invalidate();
      toast.show('Instrukcja usunięta.');
      router.replace({ pathname: '/catalog', params: { type: 'instruction' } });
    },
    onError: (error) => toast.show(describeError(error)),
  });

  if (settings.offline && ready !== true) {
    return ready === undefined ? (
      <Screen>
        <Loading />
      </Screen>
    ) : (
      <OfflineDataScreen title="Instrukcja" name="instructions" />
    );
  }
  if (id === null) return <NotFoundScreen />;

  const ins = instruction.data;
  const isAuthor = !!ins && sameUser(ins.author.username, settings.username);
  const missingById = new Map((missing.data?.missing ?? []).map((m) => [m.component_id, m]));

  return (
    <Screen
      refreshing={instruction.isRefetching}
      onRefresh={() => {
        instruction.refetch();
        missing.refetch();
      }}
    >
      {instruction.isPending ? <Loading /> : null}
      {instruction.isError ? <ErrorCard error={instruction.error} onRetry={() => instruction.refetch()} /> : null}
      {ins ? (
        <>
          <Heading title={ins.title} raw />
          {ins.author.username ? <AppText raw variant="p">{`${t('Autor')}: ${ins.author.username}`}</AppText> : null}
          <HeroImages
            alt={ins.title}
            images={ins.images.map((img) => ({ ...img, uri: imageUri(settings.serverUrl, img) ?? '' }))}
          />

          <Section title="Potrzebne komponenty">
            {ins.components.length === 0 ? <AppText variant="p">Brak</AppText> : null}
            {missing.isError ? <ErrorCard error={missing.error} onRetry={() => missing.refetch()} /> : null}
            {settings.offline ? <ServerOnlyNote text="Stan „mam / brakuje” wymaga połączenia z serwerem." /> : null}
            {ins.components.map((c) => {
              const lack = missingById.get(c.component_id);
              return (
                <View key={c.component_id}>
                  <LinkLine
                    onPress={() => router.push(`/component/${c.component_id}`)}
                    right={
                      missing.data ? (
                        lack ? (
                          <Tag label={`${t('brakuje')} ${lack.missing}`} tone="warn" raw />
                        ) : (
                          <Tag label="w posiadaniu" tone="good" />
                        )
                      ) : null
                    }
                  >
                    <AppText raw color={colors.accent} style={styles.part} numberOfLines={2}>
                      {`${c.name ? `${c.name} (${c.part_number})` : c.part_number} · ${c.quantity} ${t('szt.')}`}
                    </AppText>
                  </LinkLine>
                  {lack ? <MissingDetails item={lack} /> : null}
                </View>
              );
            })}
          </Section>

          <Section title="Instrukcja">
            <Card>
              <MarkdownView source={ins.content} />
            </Card>
          </Section>

          {isAuthor ? (
            confirmDelete ? (
              <Card notice>
                <AppText>Usunąć tę instrukcję?</AppText>
                <Actions>
                  <Button
                    label="Usuń"
                    icon={Trash2}
                    onPress={() => remove.mutate()}
                    loading={remove.isPending}
                    style={styles.action}
                  />
                  <Button label="Anuluj" variant="muted" onPress={() => setConfirmDelete(false)} style={styles.action} />
                </Actions>
              </Card>
            ) : (
              <Actions>
                <Button
                  label="Edytuj"
                  icon={Pencil}
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/instruction/edit', params: { id: String(ins.id) } })}
                  style={styles.action}
                />
                <Button
                  label="Usuń"
                  icon={Trash2}
                  variant="muted"
                  onPress={() => setConfirmDelete(true)}
                  style={styles.action}
                />
              </Actions>
            )
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  part: { fontSize: 11 },
  missing: { paddingLeft: 12, paddingVertical: 6 },
  missingLine: { marginVertical: 2 },
  action: { flex: 1, minWidth: 125 },
});

export default function InstructionScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const wide = useWideLayout();
  return wide ? <DeskInstruction id={Number(params.id)} /> : <PhoneInstructionScreen />;
}
