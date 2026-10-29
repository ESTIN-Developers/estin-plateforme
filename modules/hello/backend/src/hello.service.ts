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

/** Logique métier : testée unitairement (hello.service.spec.ts), sans HTTP. */
@Injectable()
export class HelloService {
  getStatus(): ModuleStatus {
    return {
      module: 'hello',
      label: 'Hello module',
      message: 'Bonjour depuis Hello module !',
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
