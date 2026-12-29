import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

export interface ModuleStatus {
  module: string;
  label: string;
  message: string;
}

export interface Greeting {
  message: string;
}

/** Logique métier : testée unitairement (pfe-iris.service.spec.ts), sans HTTP. */
@Injectable()
export class PfeIrisService {
  getStatus(): ModuleStatus {
    return {
      module: 'pfe-iris',
      label: 'PFE IRIS',
      message: 'Bonjour depuis le module PFE IRIS !',
    };
  }

  greet(name: string): Greeting {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, {
        fields: [
          {
            path: 'name',
            rule: trimmed.length < 2 ? 'MIN_LENGTH' : 'MAX_LENGTH',
            message: 'Le nom doit contenir entre 2 et 50 caractères.',
          },
        ],
      });
    }
    return { message: `Bonjour ${trimmed} !` };
  }
}
