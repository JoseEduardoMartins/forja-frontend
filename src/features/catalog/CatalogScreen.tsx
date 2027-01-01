import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { browseCatalog } from '@/domain/catalog/browse';
import { PATTERN_LABELS } from '@/domain/generator/labels';
import type { MovementPattern } from '@/domain/types';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, type ChoiceOption, EmptyState, Screen, SingleChoice, Text, TextField } from '@/ui';

import { PATTERN_CHOICES } from './labels';

const ALL = 'all';
const close = () => (router.canGoBack() ? router.back() : router.replace('/workout'));

/**
 * O catálogo (6.6): busca, filtros por músculo, padrão e "disponível neste ambiente", e as marcas
 * de favorito, bloqueado e exercício próprio em texto, não só em cor. Inclui os próprios da conta.
 */
export function CatalogScreen() {
  const { repositories, userId } = useLocalData();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<string>(ALL);
  const [pattern, setPattern] = useState<MovementPattern | typeof ALL>(ALL);
  const patternOptions: ChoiceOption<MovementPattern | typeof ALL>[] = [
    { value: ALL, label: 'Todos' },
    ...PATTERN_CHOICES,
  ];
  const [environmentId, setEnvironmentId] = useState<string>(ALL);
  const [showFilters, setShowFilters] = useState(false);

  const catalog = repositories.catalog.domainCatalog({ ownerId: userId });
  const own = new Set(repositories.catalog.customExerciseIds(userId));
  const favorites = new Set(repositories.exercisePreferences.favoriteIds());
  const blocked = new Set(repositories.exercisePreferences.blockedIds());
  const environments = repositories.environments.list();
  const environment =
    environmentId === ALL
      ? null
      : (repositories.generation.environment(environmentId)?.environment ?? null);
  const muscles = [...catalog.muscleGroups].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const shown = browseCatalog(catalog, {
    query,
    muscleGroupId: muscle === ALL ? null : muscle,
    pattern: pattern === ALL ? null : pattern,
    environment,
  });
  const activeFilters = [muscle, pattern, environmentId].filter((v) => v !== ALL).length;
  const clear = () => {
    setQuery('');
    setMuscle(ALL);
    setPattern(ALL);
    setEnvironmentId(ALL);
  };

  return (
    <Screen scroll>
      <Text variant="title">Catálogo de exercícios</Text>
      <TextField
        label="Buscar exercício"
        value={query}
        onChangeText={setQuery}
        testID="catalog-search"
      />
      <Button
        label={
          activeFilters
            ? `${showFilters ? 'Esconder' : 'Mostrar'} filtros (${activeFilters} ${activeFilters === 1 ? 'ativo' : 'ativos'})`
            : `${showFilters ? 'Esconder' : 'Mostrar'} filtros`
        }
        variant="secondary"
        accessibilityState={{ expanded: showFilters }}
        onPress={() => setShowFilters((v) => !v)}
        testID="catalog-filters-toggle"
      />
      {showFilters ? (
        <View className="gap-4" testID="catalog-filters">
          <SingleChoice
            label="Músculo"
            options={[
              { value: ALL, label: 'Todos' },
              ...muscles.map((m) => ({ value: m.id, label: m.name })),
            ]}
            value={muscle}
            onChange={setMuscle}
            testID="catalog-muscle"
          />
          <SingleChoice<MovementPattern | typeof ALL>
            label="Padrão de movimento"
            options={patternOptions}
            value={pattern}
            onChange={setPattern}
            testID="catalog-pattern"
          />
          <SingleChoice
            label="Disponível em"
            options={[
              { value: ALL, label: 'Qualquer lugar' },
              ...environments.map((e) => ({ value: e.id, label: e.name })),
            ]}
            value={environmentId}
            onChange={setEnvironmentId}
            testID="catalog-environment"
          />
        </View>
      ) : null}
      <Button
        label="Criar exercício"
        variant="secondary"
        onPress={() => router.push('/custom-exercise/new')}
        testID="catalog-create"
      />
      <Text variant="caption" accessibilityLiveRegion="polite" testID="catalog-count">
        {shown.length === 1 ? '1 exercício' : `${shown.length} exercícios`}
      </Text>
      {shown.length === 0 ? (
        <View testID="catalog-empty">
          <EmptyState
            title="Nenhum exercício encontrado"
            description="Mude a busca ou os filtros."
          />
          <Button label="Limpar filtros" variant="ghost" onPress={clear} testID="catalog-clear" />
        </View>
      ) : (
        <View className="gap-2">
          {shown.map((exercise) => {
            const marks = [
              own.has(exercise.id) ? 'Meu exercício' : null,
              favorites.has(exercise.id) ? 'Favorito' : null,
              blocked.has(exercise.id) ? 'Bloqueado' : null,
            ].filter((m): m is string => m !== null);
            const detail = [PATTERN_LABELS[exercise.movementPattern], ...marks].join(' · ');
            return (
              <Pressable
                key={exercise.id}
                accessibilityRole="button"
                accessibilityLabel={`${exercise.name}. ${detail}`}
                onPress={() => router.push(`/catalog/${exercise.id}`)}
                className="min-h-12 gap-0.5 rounded-xl border border-border bg-surface p-3"
                testID={`catalog-${exercise.id}`}
              >
                <Text className="text-base font-semibold text-foreground">{exercise.name}</Text>
                <Text variant="caption" testID={`catalog-${exercise.id}-detail`}>
                  {detail}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Button label="Fechar" variant="ghost" onPress={close} testID="catalog-close" />
    </Screen>
  );
}
