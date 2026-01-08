import fontkit from '@pdf-lib/fontkit';
import type { PDFField, PDFWidgetAnnotation } from 'pdf-lib';
import {
  PDFCheckBox,
  PDFDict,
  type PDFDocument,
  PDFName,
  PDFRadioGroup,
  PDFRef,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  rotateInPlace,
  translate,
} from 'pdf-lib';

import { NEXT_PUBLIC_WEBAPP_URL } from '../../constants/app';

export const removeOptionalContentGroups = (document: PDFDocument) => {
  const context = document.context;
  const catalog = context.lookup(context.trailerInfo.Root);
  if (catalog instanceof PDFDict) {
    catalog.delete(PDFName.of('OCProperties'));
  }
};

export const flattenForm = async (document: PDFDocument) => {
  removeOptionalContentGroups(document);

  const form = document.getForm();

  const fontNoto = await fetch(`${NEXT_PUBLIC_WEBAPP_URL()}/fonts/noto-sans.ttf`).then(
    async (res) => res.arrayBuffer(),
  );

  document.registerFontkit(fontkit);

  const font = await document.embedFont(fontNoto);

  try {
    form.updateFieldAppearances(font);
  } catch (error: any) {
    if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
      console.warn('Failed to update field appearances due to null parent. Attempting individual field updates.');
      // Try to update appearances for each field individually
      for (const field of form.getFields()) {
        try {
          field.updateAppearances();
        } catch (fieldError) {
          // Ignore individual field appearance errors
        }
      }
    } else {
      throw error;
    }
  }

  for (const field of form.getFields()) {
    try {
      // Safely get widgets, handling null parent errors
      let widgets;
      try {
        widgets = field.acroField.getWidgets();
      } catch (error: any) {
        if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
          console.warn(`Skipping field with null parent: ${field.getName ? field.getName() : 'unknown'}`);
          // Try to set ReadOnly as a fallback security measure
          try {
            field.enableReadOnly();
          } catch (readOnlyError) {
            // Ignore read-only errors
          }
          continue;
        }
        throw error;
      }

      for (const widget of widgets) {
        flattenWidget(document, field, widget);
      }

      try {
        form.removeField(field);
      } catch (error: any) {
        if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
          console.warn(`Could not remove field with null parent: ${field.getName ? field.getName() : 'unknown'}`);
        } else {
          console.error(error);
        }
      }
    } catch (error: any) {
      if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
        console.warn(`Skipping field with null parent: ${field.getName ? field.getName() : 'unknown'}`);
        continue;
      }
      throw error;
    }
  }
};

const getPageForWidget = (document: PDFDocument, widget: PDFWidgetAnnotation) => {
  const pageRef = widget.P();

  let page = document.getPages().find((page) => page.ref === pageRef);

  if (!page) {
    const widgetRef = document.context.getObjectRef(widget.dict);

    if (!widgetRef) {
      return null;
    }

    page = document.findPageForAnnotationRef(widgetRef);

    if (!page) {
      return null;
    }
  }

  return page;
};

const getAppearanceRefForWidget = (field: PDFField, widget: PDFWidgetAnnotation) => {
  try {
    const normalAppearance = widget.getNormalAppearance();
    let normalAppearanceRef: PDFRef | null = null;

    if (normalAppearance instanceof PDFRef) {
      normalAppearanceRef = normalAppearance;
    }

    if (
      normalAppearance instanceof PDFDict &&
      (field instanceof PDFCheckBox || field instanceof PDFRadioGroup)
    ) {
      try {
        const value = field.acroField.getValue();
        const ref = normalAppearance.get(value) ?? normalAppearance.get(PDFName.of('Off'));

        if (ref instanceof PDFRef) {
          normalAppearanceRef = ref;
        }
      } catch (error: any) {
        if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
          // Fallback to 'Off' state if we can't get the value
          const ref = normalAppearance.get(PDFName.of('Off'));
          if (ref instanceof PDFRef) {
            normalAppearanceRef = ref;
          }
        } else {
          throw error;
        }
      }
    }

    return normalAppearanceRef;
  } catch (error) {
    console.error(error);

    return null;
  }
};

const flattenWidget = (document: PDFDocument, field: PDFField, widget: PDFWidgetAnnotation) => {
  try {
    const page = getPageForWidget(document, widget);

    if (!page) {
      return;
    }

    const appearanceRef = getAppearanceRefForWidget(field, widget);

    if (!appearanceRef) {
      return;
    }

    const xObjectKey = page.node.newXObject('FlatWidget', appearanceRef);

    const rectangle = widget.getRectangle();
    const operators = [
      pushGraphicsState(),
      translate(rectangle.x, rectangle.y),
      ...rotateInPlace({ ...rectangle, rotation: 0 }),
      drawObject(xObjectKey),
      popGraphicsState(),
    ].filter((op) => !!op);

    page.pushOperators(...operators);
  } catch (error) {
    console.error(error);
  }
};
