import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
} from 'pdf-lib';

/**
 * Safely get text from a PDF text field, handling null parent errors
 */
export function safeGetFieldText(field: PDFTextField): string {
  try {
    return field.getText() || '';
  } catch (error: any) {
    if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
      return '';
    }
    throw error;
  }
}

/**
 * Safely get value from any PDF form field type
 */
export function safeGetFieldValue(field: any): string {
  try {
    if (field instanceof PDFTextField) {
      return safeGetFieldText(field);
    } else if (field instanceof PDFCheckBox) {
      return field.isChecked() ? 'checked' : '';
    } else if (field instanceof PDFDropdown) {
      const selected = field.getSelected();
      return Array.isArray(selected) ? selected.join(', ') : selected || '';
    } else if (field instanceof PDFRadioGroup) {
      return field.getSelected() || '';
    }
    return '';
  } catch (error: any) {
    if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
      console.warn(`Skipping field with null parent: ${field.getName ? field.getName() : 'unknown'}`);
      return '';
    }
    throw error;
  }
}

/**
 * Safely process all form fields in a PDF, skipping problematic ones
 */
export async function safeProcessFormFields(
  pdfDoc: PDFDocument,
  processor: (field: any) => void | Promise<void>,
): Promise<void> {
  const form = pdfDoc.getForm();
  const fields = form.getFields();

  for (const field of fields) {
    try {
      await processor(field);
    } catch (error: any) {
      if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
        continue;
      }
      throw error;
    }
  }
}

/**
 * Safely flatten form fields with fallback strategies
 */
export async function safeFlattenForm(pdfDoc: PDFDocument): Promise<void> {
  const form = pdfDoc.getForm();

  try {
    // 1. Try standard bulk flattening
    form.flatten();
  } catch (error: any) {
    if (error.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
      console.warn('Standard flatten failed due to null parent. Attempting resilience strategy.');

      const fields = form.getFields();

      // 2. Attempt to update appearances for all fields first
      // This ensures data is visible even if flattening fails later
      for (const field of fields) {
        try {
          // pdf-lib doesn't always expose needsAppearancesUpdate publically,
          // so we generally just force update or catch the error.
          field.updateAppearances();
        } catch (e) {
          // Ignore appearance errors (common with missing fonts)
        }
      }

      // 3. Flatten fields one by one
      for (const field of fields) {
        try {
          form.flatten({ fields: [field.getName()] });
        } catch (fieldError: any) {
          if (fieldError.message?.includes('Expected instance of PDFDict, but got instance of PDFNull')) {
            // 4. If flattening fails, try to set ReadOnly as a fallback security measure
            try {
              field.enableReadOnly();
            } catch (readOnlyError) {
              console.warn(`Could not set ReadOnly on corrupted field: ${field.getName()}`);
            }
          } else {
            // If it's a different error, we might want to throw or log
            console.warn(`Failed to flatten field ${field.getName()}: ${fieldError.message}`);
          }
        }
      }
    } else {
      throw error; // Re-throw if it's not the specific error we can handle
    }
  }
}

