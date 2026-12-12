import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AnnotationLayer } from '@/core/supabase/database.types';
import type { ToolbarDockEdge } from '@/features/annotations/types';
import { NumericSliderRow } from '@/shared/ui/numeric-slider-row';
import { PrimaryButton } from '@/shared/ui/primary-button';

export interface LayersPanelModalProps {
  visible: boolean;
  layers: readonly AnnotationLayer[];
  activeLayerId: string;
  dockEdge?: ToolbarDockEdge;
  onClose: () => void;
  onSelectLayer: (layerId: string) => void;
  onAddLayer: () => void;
  onToggleVisibility: (layerId: string) => void;
  onChangeLayerOpacity: (layerId: string, opacity: number) => void;
  onRenameLayer: (layerId: string, newName: string) => void;
  onMoveLayerOrder: (layerId: string, direction: 'up' | 'down') => void;
  onDeleteLayer: (layerId: string) => void;
}

/**
 * Painel de Camadas (Layers) estilo Sketchbook em tema claro:
 * Exibe as camadas do topo (frente) para a base (fundo), permitindo adicionar,
 * selecionar, mostrar/ocultar, ajustar opacidade individual (0%..100%),
 * reordenar, renomear e excluir.
 */
export function LayersPanelModal({
  visible,
  layers,
  activeLayerId,
  dockEdge = 'bottom',
  onClose,
  onSelectLayer,
  onAddLayer,
  onToggleVisibility,
  onChangeLayerOpacity,
  onRenameLayer,
  onMoveLayerOrder,
  onDeleteLayer,
}: LayersPanelModalProps) {
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');

  // Em apps de desenho, a lista exibe a camada superior primeiro (índice mais alto no topo)
  const displayLayers = [...layers].reverse();
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];

  const commitRename = (layerId: string) => {
    const trimmed = editingName.trim();
    if (trimmed.length > 0) {
      onRenameLayer(layerId, trimmed.slice(0, 60));
    }
    setEditingLayerId(null);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          dockEdge === 'left'
            ? styles.anchorLeft
            : dockEdge === 'right'
              ? styles.anchorRight
              : dockEdge === 'top'
                ? styles.anchorTop
                : styles.anchorBottom,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Camadas ({layers.length})</Text>
              <Text style={styles.subtitle}>
                Novos traços e a borracha atuam na camada ativa.
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Adicionar nova camada"
              onPress={onAddLayer}
              style={({ pressed }) => [
                styles.addBtn,
                pressed ? styles.addBtnPressed : null,
              ]}
            >
              <Ionicons name="add" size={20} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Nova</Text>
            </Pressable>
          </View>

          {activeLayer ? (
            <View style={styles.opacityBox}>
              <NumericSliderRow
                label={`Opacidade de "${activeLayer.name}"`}
                value={Math.round(activeLayer.opacity * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                onChange={(percent) => {
                  onChangeLayerOpacity(activeLayer.id, percent / 100);
                }}
              />
            </View>
          ) : null}

          <FlatList
            data={displayLayers}
            keyExtractor={(item) => item.id}
            style={styles.list}
            renderItem={({ item, index }) => {
              const isSelected = item.id === activeLayerId;
              const isTopmost = index === 0;
              const isBottommost = index === displayLayers.length - 1;
              const isEditingThis = editingLayerId === item.id;

              return (
                <View
                  style={[
                    styles.layerRow,
                    isSelected ? styles.layerRowActive : null,
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      item.visible ? 'Ocultar camada' : 'Mostrar camada'
                    }
                    onPress={() => onToggleVisibility(item.id)}
                    style={styles.iconBtn}
                  >
                    <Ionicons
                      name={item.visible ? 'eye-outline' : 'eye-off-outline'}
                      size={21}
                      color={item.visible ? '#1E293B' : '#94A3B8'}
                    />
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onSelectLayer(item.id)}
                    style={styles.layerMainArea}
                  >
                    {isEditingThis ? (
                      <TextInput
                        value={editingName}
                        onChangeText={setEditingName}
                        onBlur={() => commitRename(item.id)}
                        onSubmitEditing={() => commitRename(item.id)}
                        autoFocus
                        maxLength={60}
                        style={styles.renameInput}
                      />
                    ) : (
                      <>
                        <Text numberOfLines={1} style={styles.layerName}>
                          {item.name}
                        </Text>
                        <Text style={styles.layerMeta}>
                          {isSelected ? 'Camada ativa · ' : ''}
                          {Math.round(item.opacity * 100)}% opacidade
                        </Text>
                      </>
                    )}
                  </Pressable>

                  <View style={styles.rowActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Renomear camada"
                      onPress={() => {
                        setEditingLayerId(item.id);
                        setEditingName(item.name);
                      }}
                      style={styles.smallActionBtn}
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={17}
                        color="#475569"
                      />
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Subir camada"
                      disabled={isTopmost}
                      onPress={() => onMoveLayerOrder(item.id, 'up')}
                      style={styles.smallActionBtn}
                    >
                      <Ionicons
                        name="arrow-up"
                        size={17}
                        color={isTopmost ? '#CBD5E1' : '#475569'}
                      />
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Descer camada"
                      disabled={isBottommost}
                      onPress={() => onMoveLayerOrder(item.id, 'down')}
                      style={styles.smallActionBtn}
                    >
                      <Ionicons
                        name="arrow-down"
                        size={17}
                        color={isBottommost ? '#CBD5E1' : '#475569'}
                      />
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Excluir camada"
                      disabled={layers.length <= 1}
                      onPress={() => onDeleteLayer(item.id)}
                      style={styles.smallActionBtn}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={17}
                        color={layers.length <= 1 ? '#CBD5E1' : '#DC2626'}
                      />
                    </Pressable>
                  </View>
                </View>
              );
            }}
          />

          <PrimaryButton
            title="Concluir"
            variant="secondary"
            onPress={onClose}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
    padding: 16,
  },
  anchorBottom: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 80,
  },
  anchorTop: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 80,
  },
  anchorLeft: {
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingLeft: 80,
  },
  anchorRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 80,
  },
  sheet: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '78%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#1E1B4B',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
  },
  addBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtnPressed: {
    opacity: 0.88,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  opacityBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
  },
  list: {
    maxHeight: 280,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
  },
  layerRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 6,
  },
  layerRowActive: {
    backgroundColor: '#EFF6FF',
  },
  iconBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerMainArea: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 2,
  },
  layerName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  layerMeta: {
    fontSize: 12,
    color: '#64748B',
  },
  renameInput: {
    height: 36,
    borderWidth: 1,
    borderColor: '#1D4ED8',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  smallActionBtn: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
