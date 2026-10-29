import { Controller, Get } from '@nestjs/common';
import { Public } from '@estin/shell-nest';

/** Routes propres à la coque : /api/v1/shell/… */
@Controller('shell')
export class ShellController {
  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
