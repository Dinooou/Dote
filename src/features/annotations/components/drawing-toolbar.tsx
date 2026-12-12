import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { StrokeTool } from '@/core/supabase/database.types';
import {
  type BrushSettings,
  type EditorTool,
  MAX_BRUSH_WIDTH,
  MIN_BRUSH_WIDTH,
  QUICK_COLOR_SWATCHES,
} from '@/features/annotations/types';
import { NumericSliderRow } from '@/shared/ui/numeric-slider-row';

export interface DrawingToolbarProps {
  activeTool: EditorTool;
  brushSettings: BrushSettings;
  layerCount: number;
  activeLayerName: string;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: EditorTool) => void;
  onUpdateBrush: (patch: Partial<BrushSettings>) => void;
  onOpenColorMatrix: () => void;
  onOpenLayers: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

const TOOL_ITEMS: {
  id: EditorTool;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: 'pen', label: 'Caneta', icon: 'pencil' },
  { id: 'pencil', label: 'Lápis', icon: 'create-outline' },
  { id: 'brush', label: 'Pincel', icon: 'brush' },
  { id: 'highlighter', label: 'Marca-texto', icon: 'color-wand-outline' },
  { id: 'eraser', label: 'Borracha', icon: 'tablet-landscape-outline' },
  { id: 'text', label: 'Texto', icon: 'text' },
  { id: 'postit', label: 'Post-it', icon: 'document-text-outline' },
];

export function isBrushOrEraserTool(tool: EditorTool): tool is StrokeTool {
  return (
    tool === 'pen' ||
    tool === 'pencil' ||
    tool === 'brush' ||
    tool === 'highlighter' ||
    tool === 'eraser'
  );
}

export function DrawingToolbar({
  activeTool,
  brushSettings,
  layerCount,
  activeLayerName,
  canUndo,
  canRedo,
  onSelectTool,
  onUpdateBrush,
  onOpenColorMatrix,
  onOpenLayers,
  onUndo,
  onRedo,
}: DrawingToolbarProps) {
  const [isBrushPanelExpanded, setIsBrushPanelExpanded] = useState(false);

  const isBrush = isBrushOrEraserTool(activeTool);
  const isEraser = activeTool === 'eraser';

  return (
    <View style={styles.container}>
      {/* Painel expansível de parâmetros finos do pincel (Espessura, Dureza e Opacidade com Slider + Número) */}
      {isBrush && isBrushPanelExpanded ? (
        <View style={styles.slidersDrawer}>
          <View style={styles.drawerHeader}>
            <Text style={styles.drawerTitle}>
              Ajustes de{' '}
              {TOOL_ITEMS.find((t) => t.id === activeTool)?.label ?? 'Pincel'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsBrushPanelExpanded(false)}
              style={styles.closeDrawerBtn}
            >
              <Ionicons name="chevron-down" size={18} color="#475569" />
              <Text style={styles.closeDrawerText}>Recolher</Text>
            </Pressable>
          </View>

          <NumericSliderRow
            label="Espessura da linha"
            value={brushSettings.width}
            min={MIN_BRUSH_WIDTH}
            max={MAX_BRUSH_WIDTH}
            step={0.5}
            unit="px"
            onChange={(width) => onUpdateBrush({ width })}
          />

          <NumericSliderRow
            label="Dureza da ponta"
            value={Math.round(brushSettings.hardness * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(pct) => onUpdateBrush({ hardness: pct / 100 })}
          />

          <NumericSliderRow
            label={isEraser ? 'Força / Opacidade da borracha' : 'Opacidade'}
            value={Math.round(brushSettings.opacity * 100)}
            min={5}
            max={100}
            step={1}
            unit="%"
            onChange={(pct) => onUpdateBrush({ opacity: pct / 100 })}
          />
        </View>
      ) : null}

      {/* Linha de Cor, Resumo de Espessura/Dureza/Opacidade e Camada Ativa */}
      {isBrush ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subBarRow}
        >
          {/* Botão que abre o resumo/sliders de Espessura, Dureza e Opacidade */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ajustar espessura, dureza e opacidade"
            onPress={() => setIsBrushPanelExpanded((prev) => !prev)}
            style={[
              styles.brushSummaryPill,
              isBrushPanelExpanded ? styles.brushSummaryPillActive : null,
            ]}
          >
            <View
              style={[
                styles.tipPreviewDot,
                {
                  width: Math.min(20, Math.max(5, brushSettings.width * 0.45)),
                  height: Math.min(20, Math.max(5, brushSettings.width * 0.45)),
                  backgroundColor: isEraser ? '#94A3B8' : brushSettings.color,
                  opacity: Math.max(0.25, brushSettings.opacity),
                },
              ]}
            />
            <Text style={styles.brushSummaryText}>
              {brushSettings.width}px · Dur.{' '}
              {Math.round(brushSettings.hardness * 100)}% · Opac.{' '}
              {Math.round(brushSettings.opacity * 100)}%
            </Text>
            <Ionicons
              name={isBrushPanelExpanded ? 'chevron-down' : 'options-outline'}
              size={16}
              color="#1D4ED8"
            />
          </Pressable>

          {/* Seletor de Cor (Matriz 2D + Escala + Amostras rápidas) */}
          {!isEraser ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Abrir matriz e escala de cores"
                onPress={onOpenColorMatrix}
                style={styles.matrixTriggerBtn}
              >
                <View
                  style={[
                    styles.activeColorCircle,
                    { backgroundColor: brushSettings.color },
                  ]}
                />
                <Text style={styles.matrixTriggerText}>Matriz</Text>
              </Pressable>

              <View style={styles.quickColorsGroup}>
                {QUICK_COLOR_SWATCHES.map((hex) => {
                  const selected =
                    brushSettings.color.toUpperCase() === hex.toUpperCase();
                  return (
                    <Pressable
                      key={hex}
                      accessibilityRole="button"
                      accessibilityLabel={`Cor rápida ${hex}`}
                      onPress={() => onUpdateBrush({ color: hex })}
                      style={styles.swatchTouch}
                    >
                      <View
                        style={[
                          styles.swatchDot,
                          { backgroundColor: hex },
                          selected ? styles.swatchDotSelected : null,
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </ScrollView>
      ) : (
        <View style={styles.overlayToolHintBar}>
          <Ionicons
            name="hand-left-outline"
            size={17}
            color="#1D4ED8"
          />
          <Text style={styles.overlayToolHintText}>
            {activeTool === 'text'
              ? 'Toque em qualquer ponto da página para inserir um texto editável (ou toque em um texto existente para editar/arrastar).'
              : 'Toque em qualquer ponto da página para colar um Post-it (ou toque/arraste um Post-it existente).'}
          </Text>
        </View>
      )}

      {/* Linha Principal: Instrumentos Sketchbook + Camadas + Desfazer / Refazer */}
      <View style={styles.mainBarRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.toolsScroll}
        >
          {TOOL_ITEMS.map((item) => {
            const selected = activeTool === item.id;
            const isEraserItem = item.id === 'eraser';
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected }}
                onPress={() => onSelectTool(item.id)}
                style={[
                  styles.toolBtn,
                  selected
                    ? isEraserItem
                      ? styles.toolBtnEraserActive
                      : styles.toolBtnActive
                    : null,
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={18}
                  color={selected ? '#FFFFFF' : '#334155'}
                />
                <Text
                  style={[
                    styles.toolBtnLabel,
                    selected ? styles.toolBtnLabelActive : null,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.rightActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Camadas (${activeLayerName})`}
            onPress={onOpenLayers}
            style={styles.layersBtn}
          >
            <Ionicons name="layers-outline" size={20} color="#1D4ED8" />
            <Text style={styles.layersBadgeText}>{layerCount}</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Desfazer"
            disabled={!canUndo}
            onPress={onUndo}
            style={[
              styles.historyBtn,
              !canUndo ? styles.historyBtnDisabled : null,
            ]}
          >
            <Ionicons
              name="arrow-undo"
              size={20}
              color={canUndo ? '#0F172A' : '#CBD5E1'}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refazer"
            disabled={!canRedo}
            onPress={onRedo}
            style={[
              styles.historyBtn,
              !canRedo ? styles.historyBtnDisabled : null,
            ]}
          >
            <Ionicons
              name="arrow-redo"
              size={20}
              color={canRedo ? '#0F172A' : '#CBD5E1'}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  slidersDrawer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 10,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drawerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeDrawerBtn: {
    minHeight: 34,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  closeDrawerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  subBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  brushSummaryPill: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brushSummaryPillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  tipPreviewDot: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.2)',
  },
  brushSummaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  matrixTriggerBtn: {
    minHeight: 42,
    paddingHorizontal: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  activeColorCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
  },
  matrixTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  quickColorsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  swatchTouch: {
    width: 38,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  swatchDotSelected: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: '#1D4ED8',
  },
  overlayToolHintBar: {
    minHeight: 40,
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  overlayToolHintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#1E40AF',
    fontWeight: '600',
  },
  mainBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolBtn: {
    minHeight: 46,
    paddingHorizontal: 11,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  toolBtnActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  toolBtnEraserActive: {
    backgroundColor: '#E11D48',
    borderColor: '#E11D48',
  },
  toolBtnLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  toolBtnLabelActive: {
    color: '#FFFFFF',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  layersBtn: {
    minHeight: 46,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  layersBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  historyBtn: {
    width: 44,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyBtnDisabled: {
    opacity: 0.45,
  },
});
