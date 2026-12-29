import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Edge } from 'react-native-safe-area-context';

import { cn } from '../cn';

export type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  className?: string;
};

/** Contêiner de tela: fundo do tema, área segura e rolagem opcional. */
export function Screen({ children, scroll = false, edges = ['top'], className }: ScreenProps) {
  const content = <View className={cn('flex-1 gap-4 px-5 py-4', className)}>{children}</View>;
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-background">
      {scroll ? (
        <ScrollView contentContainerClassName="flex-grow" keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}
