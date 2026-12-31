import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  applyTemplate,
  CATEGORY_ORDER,
  chooseType,
  editName,
  ENVIRONMENT_LIMITS,
  ENVIRONMENT_TYPE_NAMES,
  ENVIRONMENT_TYPES,
  markCategory,
  markItem,
  matchesSearch,
  toDomainEnvironment,
  unmarkCategory,
  unmarkItem,
} from '@/domain/environment/form';
import type { EnvironmentTemplate } from '@/domain/environment/templates';
import type { Catalog, Equipment } from '@/domain/types';
import {
  Button,
  colorTokens,
  MultiChoice,
  SingleChoice,
  Text,
  TextField,
  toRgbString,
  useTheme,
} from '@/ui';

import { EnvironmentSummaryCard } from './EnvironmentSummaryCard';
import { CATEGORY_TEXT, IMPACT_OPTIONS, SPACE_OPTIONS } from './labels';
import { LoadDetails } from './LoadDetails';
import type { EnvironmentFormController } from './useEnvironmentForm';

type Props = {
  catalog: Catalog;
  templates: readonly EnvironmentTemplate[];
  controller: EnvironmentFormController;
  now(): string;
};

const typeOptions = ENVIRONMENT_TYPES.map((t) => ({ value: t, label: ENVIRONMENT_TYPE_NAMES[t] }));

/**
 * Cadastro de um ambiente (continuação, 3.1): onde treina, ponto de partida, ajuste da lista por
 * categoria com busca, objetos da casa com confirmação de segurança, detalhes opcionais e o
 * resumo em tempo real.
 */
export function EnvironmentForm({ catalog, templates, controller, now }: Props) {
  const { form, setForm, errors } = controller;
  const { colorScheme } = useTheme();
  const tokens = colorTokens[colorScheme];
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState<Equipment | null>(null);
  const [showLoads, setShowLoads] = useState(false);

  const environment = useMemo(() => toDomainEnvironment(form), [form]);
  const template = templates.find((t) => t.slug === form.templateSlug);
  const marked = (e: Equipment) => Boolean(form.items[e.id]);
  const visible = catalog.equipment.filter((e) => matchesSearch(e.name, search));
  const loadItems = catalog.equipment.filter((e) => e.defaultLoadStepKg !== null && marked(e));

  // Marcar ou desmarcar um item; objeto improvisado só entra depois da confirmação.
  const toggle = (category: Equipment['category'], slugs: string[]) => {
    const inCategory = catalog.equipment.filter((e) => e.category === category);
    const added = inCategory.find((e) => slugs.includes(e.slug) && !marked(e));
    const removed = inCategory.find((e) => !slugs.includes(e.slug) && marked(e));
    if (added?.isImprovised) setPending(added);
    else if (added) setForm((f) => markItem(f, added, catalog));
    else if (removed) setForm((f) => unmarkItem(f, removed.id));
  };

  return (
    <View className="gap-6">
      <SingleChoice
        label="Onde você treina?"
        options={typeOptions}
        value={form.type}
        onChange={(type) => setForm((f) => chooseType(f, type))}
        testID="environment-type"
      />

      <TextField
        label="Nome do ambiente"
        value={form.name}
        onChangeText={(name) => setForm((f) => editName(f, name))}
        error={form.nameEdited ? errors.name : undefined}
        maxLength={ENVIRONMENT_LIMITS.name.max + 10}
        testID="environment-name"
      />

      <SingleChoice
        label="O que você tem? Escolha um ponto de partida"
        options={templates.map((t) => ({
          value: t.slug,
          label: t.name,
          description: t.description,
        }))}
        value={form.templateSlug}
        onChange={(slug) => {
          const chosen = templates.find((t) => t.slug === slug);
          if (chosen) setForm((f) => applyTemplate(f, chosen, catalog));
        }}
        testID="environment-template"
      />
      {template?.needsReview ? (
        <View
          className="flex-row gap-2 rounded-xl border-2 border-primary p-3"
          accessibilityRole="alert"
          testID="environment-review"
        >
          <Ionicons
            name="alert-circle-outline"
            size={24}
            color={toRgbString(tokens.primary)}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Text className="flex-1">
            Revise a lista: desmarque o que não existe no lugar e marque o que faltar.
          </Text>
        </View>
      ) : null}

      <View className="gap-3">
        <Text variant="heading" accessibilityRole="header">
          Ajuste a lista
        </Text>
        <Text variant="muted">
          Chão e o próprio corpo já contam. Marque só o que existe no lugar.
        </Text>
        <TextField
          label="Buscar equipamento"
          value={search}
          onChangeText={setSearch}
          testID="environment-search"
        />
        {visible.length === 0 ? (
          <Text testID="environment-search-empty">Nenhum equipamento encontrado.</Text>
        ) : null}
        {CATEGORY_ORDER.map((category) => {
          const items = visible.filter((e) => e.category === category);
          if (items.length === 0) return null;
          const all = catalog.equipment.filter((e) => e.category === category);
          const canMarkAll = all.some((e) => !e.isImprovised && !marked(e));
          const anyMarked = all.some(marked);
          const text = CATEGORY_TEXT[category];
          return (
            <View key={category} className="gap-2" testID={`category-${category}`}>
              <View className="flex-row items-center gap-2">
                <Ionicons
                  name={text.icon}
                  size={22}
                  color={toRgbString(tokens.foreground)}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <Text variant="heading" className="flex-1">
                  {text.label}
                </Text>
                {canMarkAll || anyMarked ? (
                  <Button
                    label={canMarkAll ? 'Marcar todos' : 'Desmarcar todos'}
                    variant="ghost"
                    accessibilityHint={text.label}
                    onPress={() =>
                      setForm((f) =>
                        canMarkAll
                          ? markCategory(f, catalog.equipment, category, catalog)
                          : unmarkCategory(f, catalog.equipment, category),
                      )
                    }
                    testID={`category-${category}-all`}
                  />
                ) : null}
              </View>
              {category === 'household' ? (
                <Text variant="caption">
                  Só marque objetos firmes e estáveis. O app pede a sua confirmação para cada um.
                </Text>
              ) : null}
              <MultiChoice
                label={`${text.label}: equipamentos`}
                options={items.map((e) => ({ value: e.slug, label: e.name }))}
                values={items.filter(marked).map((e) => e.slug)}
                onChange={(slugs) =>
                  toggle(category, [
                    ...slugs,
                    ...all.filter((e) => marked(e) && !items.includes(e)).map((e) => e.slug),
                  ])
                }
                testID="equipment"
              />
              {pending && pending.category === category ? (
                <View
                  className="gap-3 rounded-xl border-2 border-warning p-3"
                  accessibilityRole="alert"
                  testID="improvised-confirmation"
                >
                  <Text>
                    {`Use ${pending.name.toLowerCase()} só se for firme, estável e suportar o seu peso. Confirma que é assim?`}
                  </Text>
                  <Button
                    label="Confirmo, é firme e estável"
                    onPress={() => {
                      const item = pending;
                      setPending(null);
                      setForm((f) => markItem(f, item, catalog, now()));
                    }}
                    testID="improvised-confirm"
                  />
                  <Button
                    label="Cancelar"
                    variant="secondary"
                    onPress={() => setPending(null)}
                    testID="improvised-cancel"
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      <EnvironmentSummaryCard catalog={catalog} environment={environment} />

      <View className="gap-3">
        <Text variant="heading" accessibilityRole="header">
          Detalhes opcionais
        </Text>
        <SingleChoice
          label="Espaço"
          options={SPACE_OPTIONS}
          value={form.space}
          onChange={(space) => setForm((f) => ({ ...f, space }))}
          testID="environment-space"
        />
        <SingleChoice
          label="Pode saltar ou fazer barulho?"
          options={IMPACT_OPTIONS}
          value={form.allowsImpact ? 'yes' : 'no'}
          onChange={(v) => setForm((f) => ({ ...f, allowsImpact: v === 'yes' }))}
          testID="environment-impact"
        />
        {loadItems.length > 0 ? (
          <Button
            label={showLoads ? 'Esconder detalhes de carga' : 'Informar pesos e cargas'}
            variant="secondary"
            accessibilityState={{ expanded: showLoads }}
            onPress={() => setShowLoads((s) => !s)}
            testID="load-details-toggle"
          />
        ) : null}
        {showLoads ? (
          <>
            <Text variant="caption">Sem esses detalhes, o app não inventa limites de carga.</Text>
            {loadItems.map((e) => (
              <LoadDetails
                key={e.id}
                equipment={e}
                item={form.items[e.id]!}
                controller={controller}
              />
            ))}
          </>
        ) : null}
        {errors.loads ? (
          <Text accessibilityRole="alert" className="text-danger" testID="environment-loads-error">
            {errors.loads}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
