import { PDFCheckBox, PDFDocument, PDFDropdown, PDFRadioGroup, PDFTextField } from 'pdf-lib';

export type InsertFormValuesInPdfOptions = {
  pdf: Buffer;
  formValues: Record<string, string | boolean | number>;
};

export const insertFormValuesInPdf = async ({ pdf, formValues }: InsertFormValuesInPdfOptions) => {
  const doc = await PDFDocument.load(pdf);

  const form = doc.getForm();

  if (!form) {
    return pdf;
  }

  for (const [key, value] of Object.entries(formValues)) {
    try {
      const field = form.getField(key);

      if (!field) {
        continue;
      }

      // Check for null parent error before attempting to set values
      try {
        // Try to get the field name to check if it's accessible
        field.getName();
      } catch (error: any) {
        if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
          console.warn(`Skipping field with null parent: ${key}`);
          continue;
        }
        throw error;
      }

      if (typeof value === 'boolean' && field instanceof PDFCheckBox) {
        try {
          if (value) {
            field.check();
          } else {
            field.uncheck();
          }
        } catch (error: any) {
          if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
            console.warn(`Could not set checkbox value for field ${key}: null parent`);
            continue;
          }
          throw error;
        }
      }

      if (field instanceof PDFTextField) {
        try {
          field.setText(value.toString());
        } catch (error: any) {
          if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
            console.warn(`Could not set text value for field ${key}: null parent`);
            continue;
          }
          throw error;
        }
      }

      if (field instanceof PDFDropdown) {
        try {
          field.select(value.toString());
        } catch (error: any) {
          if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
            console.warn(`Could not set dropdown value for field ${key}: null parent`);
            continue;
          }
          throw error;
        }
      }

      if (field instanceof PDFRadioGroup) {
        try {
          field.select(value.toString());
        } catch (error: any) {
          if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
            console.warn(`Could not set radio value for field ${key}: null parent`);
            continue;
          }
          throw error;
        }
      }
    } catch (err) {
      if (err instanceof Error) {
        console.error(`Error setting value for field ${key}: ${err.message}`);
      } else {
        console.error(`Error setting value for field ${key}`);
      }
    }
  }

  return await doc.save().then((buf) => Buffer.from(buf));
};
