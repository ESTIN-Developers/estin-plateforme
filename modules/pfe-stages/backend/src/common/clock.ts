import { Injectable } from '@nestjs/common';

/** Horloge du module, remplacée dans les tests. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
