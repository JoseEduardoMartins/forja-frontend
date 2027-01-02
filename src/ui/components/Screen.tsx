import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Edge } from 'react-native-safe-area-context';

import { cn } from '../cn';

export type ScreenProps = {
  children: ReactNode;
  edges?: Edge[];
  className?: string;
};

/**
 * Contêiner de tela: fundo do tema, área segura e rolagem. Toda tela rola, para que a fonte
 * ampliada do sistema nunca esconda texto nem botões (decisão 155).
 */
export function Screen({ children, edges = ['top'], className }: ScreenProps) {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-background">
      <ScrollView
        contentContainerClassName="flex-grow"
        keyboardShouldPersistTaps="handled"
        testID="screen-scroll"
      >
        <View className={cn('flex-1 gap-4 px-5 py-4', className)}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}
