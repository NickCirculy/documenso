import type { PDFDocument } from 'pdf-lib';
import { PDFSignature, rectangle } from 'pdf-lib';

export const normalizeSignatureAppearances = (document: PDFDocument) => {
  const form = document.getForm();

  for (const field of form.getFields()) {
    try {
      // Check for null parent error before processing
      try {
        field.getName();
      } catch (error: any) {
        if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
          console.warn(`Skipping signature field with null parent: ${field.getName ? field.getName() : 'unknown'}`);
          continue;
        }
        throw error;
      }

      if (field instanceof PDFSignature) {
        try {
          const widgets = field.acroField.getWidgets();
          widgets.forEach((widget) => {
            try {
              widget.ensureAP();

              try {
                widget.getNormalAppearance();
              } catch {
                const { context } = widget.dict;

                const xobj = context.formXObject([rectangle(0, 0, 0, 0)]);

                const streamRef = context.register(xobj);

                widget.setNormalAppearance(streamRef);
              }
            } catch (error: any) {
              if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
                console.warn(`Skipping widget with null parent in signature field`);
              } else {
                throw error;
              }
            }
          });
        } catch (error: any) {
          if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
            console.warn(`Could not get widgets for signature field: null parent`);
            continue;
          }
          throw error;
        }
      }
    } catch (error: any) {
      if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
        console.warn(`Skipping field with null parent during signature normalization`);
        continue;
      }
      throw error;
    }
  }
};
