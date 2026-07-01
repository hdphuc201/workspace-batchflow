export type ExplorerResolvedStructure =
  | {
      ok: true;
      kind: 'google-docs';
      structure: {
        tabs?: readonly ExplorerDocsTab[];
      };
    }
  | {
      ok: true;
      kind: 'google-sheets';
      structure: {
        namedRanges?: readonly ExplorerNamedRange[];
        sheets?: readonly ExplorerSheetsSheet[];
      };
    }
  | {
      ok: true;
      kind: 'google-slides';
      structure: {
        slides?: readonly ExplorerSlidesSlide[];
      };
    }
  | {
      ok: true;
      kind: 'office-docx';
      structure: {
        outline?: readonly OfficeOutlineNode[];
      };
    }
  | {
      ok: true;
      kind: 'office-pptx';
      structure: {
        slides?: readonly OfficeSlideNode[];
      };
    }
  | {
      ok: true;
      kind: 'office-xlsx';
      structure: {
        worksheets?: readonly OfficeWorksheetNode[];
      };
    }
  | {
      ok: false;
    };

export interface ExplorerDocsTab {
  children?: readonly ExplorerDocsTab[];
  id: string;
  webViewLink?: string | null;
}

export interface ExplorerSheetsSheet {
  id: string;
  webViewLink?: string | null;
}

export interface ExplorerNamedRange {
  id: string;
  webViewLink?: string | null;
}

export interface ExplorerSlidesSlide {
  id: string;
  webViewLink?: string | null;
}

export interface OfficeOutlineNode {
  children?: readonly OfficeOutlineNode[];
  id: string;
  linkCapability?: 'deep-link' | 'file-link-only' | 'no-link';
  webViewLink?: string | null;
}

export interface OfficeSlideNode {
  id: string;
  linkCapability?: 'deep-link' | 'file-link-only' | 'no-link';
  webViewLink?: string | null;
}

export interface OfficeWorksheetNode {
  id: string;
  linkCapability?: 'deep-link' | 'file-link-only' | 'no-link';
  webViewLink?: string | null;
}

export function collectExplorerSelectedLinks(input: {
  browserFiles: readonly { recordId: string }[];
  resolvedFiles: Record<
    string,
    { structure?: ExplorerResolvedStructure | null } | undefined
  >;
  selectedInternalIds: Record<string, Set<string> | undefined>;
}) {
  const links: string[] = [];
  const seenLinks = new Set<string>();

  for (const file of input.browserFiles) {
    const resolved = input.resolvedFiles[file.recordId];
    if (!resolved?.structure || !resolved.structure.ok) {
      continue;
    }

    const selected =
      input.selectedInternalIds[file.recordId] ?? new Set<string>();
    const structure = resolved.structure;

    if (structure.kind === 'google-docs') {
      const walk = (tabs: readonly ExplorerDocsTab[]) => {
        for (const tab of tabs) {
          if (
            selected.has(tab.id) &&
            tab.webViewLink &&
            !seenLinks.has(tab.webViewLink)
          ) {
            seenLinks.add(tab.webViewLink);
            links.push(tab.webViewLink);
          }
          walk(tab.children ?? []);
        }
      };

      walk(structure.structure.tabs ?? []);
    }

    if (structure.kind === 'google-sheets') {
      for (const sheet of structure.structure.sheets ?? []) {
        if (
          selected.has(sheet.id) &&
          sheet.webViewLink &&
          !seenLinks.has(sheet.webViewLink)
        ) {
          seenLinks.add(sheet.webViewLink);
          links.push(sheet.webViewLink);
        }
      }
      for (const namedRange of structure.structure.namedRanges ?? []) {
        if (
          selected.has(namedRange.id) &&
          namedRange.webViewLink &&
          !seenLinks.has(namedRange.webViewLink)
        ) {
          seenLinks.add(namedRange.webViewLink);
          links.push(namedRange.webViewLink);
        }
      }
    }

    if (structure.kind === 'google-slides') {
      for (const slide of structure.structure.slides ?? []) {
        if (
          selected.has(slide.id) &&
          slide.webViewLink &&
          !seenLinks.has(slide.webViewLink)
        ) {
          seenLinks.add(slide.webViewLink);
          links.push(slide.webViewLink);
        }
      }
    }

    if (structure.kind === 'office-docx') {
      const walk = (outline: readonly OfficeOutlineNode[]) => {
        for (const outlineNode of outline) {
          if (
            selected.has(outlineNode.id) &&
            outlineNode.linkCapability === 'deep-link' &&
            outlineNode.webViewLink &&
            !seenLinks.has(outlineNode.webViewLink)
          ) {
            seenLinks.add(outlineNode.webViewLink);
            links.push(outlineNode.webViewLink);
          }
          walk(outlineNode.children ?? []);
        }
      };
      walk(structure.structure.outline ?? []);
    }

    if (structure.kind === 'office-pptx') {
      for (const slide of structure.structure.slides ?? []) {
        if (
          selected.has(slide.id) &&
          slide.linkCapability === 'deep-link' &&
          slide.webViewLink &&
          !seenLinks.has(slide.webViewLink)
        ) {
          seenLinks.add(slide.webViewLink);
          links.push(slide.webViewLink);
        }
      }
    }

    if (structure.kind === 'office-xlsx') {
      for (const worksheet of structure.structure.worksheets ?? []) {
        if (
          selected.has(worksheet.id) &&
          worksheet.linkCapability === 'deep-link' &&
          worksheet.webViewLink &&
          !seenLinks.has(worksheet.webViewLink)
        ) {
          seenLinks.add(worksheet.webViewLink);
          links.push(worksheet.webViewLink);
        }
      }
    }
  }

  return links;
}
