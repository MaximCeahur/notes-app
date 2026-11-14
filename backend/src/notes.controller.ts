import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from './auth';
import { DbService } from './db.service';

@Controller('notes')
@UseGuards(AuthGuard)
export class NotesController {
  constructor(private db: DbService) {}

  // Notițele mele, cu căutare după titlu
  @Get()
  async list(@Req() req, @Query('search') search: unknown = '') {
    if (typeof search !== 'string' || [...search].length > 30) {
      throw new BadRequestException('Cautarea trebuie sa fie un text de maximum 30 de caractere');
    }
    const result = await this.db.query(
      'SELECT id, title, content, is_public, created_at FROM notes WHERE user_id = $1 AND title ILIKE $2 ORDER BY id DESC',
      [req.user.sub, `%${search}%`],
    );
    return result.rows;
  }

  // Notițele publice ale tuturor utilizatorilor
  @Get('public')
  async listPublic() {
    const result = await this.db.query(
      `SELECT n.id, n.title, n.content, n.created_at, u.username
       FROM notes n JOIN users u ON u.id = n.user_id
       WHERE n.is_public ORDER BY n.id DESC`,
    );
    return result.rows;
  }

  @Get(':id')
  async get(@Req() req, @Param('id', ParseIntPipe) id: number) {
    const result = await this.db.query(
      'SELECT id, title, content, is_public, created_at FROM notes WHERE id = $1 AND (user_id = $2 OR is_public)',
      [id, req.user.sub],
    );
    if (result.rows.length === 0) {
      throw new NotFoundException('Notița nu există');
    }
    return result.rows[0];
  }

  @Post()
  async create(@Req() req, @Body() body: { title: string; content: string; isPublic?: boolean }) {
    if (!body || typeof body.title !== 'string' || !body.title.trim() || typeof body.content !== 'string' || !body.content.trim() || (body.isPublic !== undefined && typeof body.isPublic !== 'boolean')) {
      throw new BadRequestException('Completează titlul și conținutul');
    }
    const result = await this.db.query(
      `INSERT INTO notes (user_id, title, content, is_public) VALUES ($1, $2, $3, $4)
       RETURNING id, title, content, is_public, created_at`,
      [req.user.sub, body.title, body.content, !!body.isPublic],
    );
    return result.rows[0];
  }

  @Delete(':id')
  async remove(@Req() req, @Param('id', ParseIntPipe) id: number) {
    const result = await this.db.query('DELETE FROM notes WHERE id = $1 AND user_id = $2 RETURNING id', [id, req.user.sub]);
    if (result.rows.length === 0) throw new NotFoundException('Notita nu exista');
    return { deleted: true };
  }
}
