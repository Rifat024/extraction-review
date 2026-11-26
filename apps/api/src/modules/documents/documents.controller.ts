import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
  UsePipes,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { DocumentDetail, DocumentSummary, ProgressCounts, VersionText } from '@lomi/contracts';
import { toHttpError, unwrap } from '../../commons/service-result';
import { ParseIdPipe } from '../../commons/security/parse-id.pipe';
import { UPLOAD_RATE_LIMIT } from '../../commons/security/security.constants';
import { apiValidationPipe } from '../../commons/validation.pipe';
import { UPLOAD_LIMITS } from './documents.constants';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto, DocumentQueryDto } from './dto/documents.dto';
import type { UploadedPdf } from './dto/documents.interfaces';

const uploadThrottle = Throttle({ default: { limit: UPLOAD_RATE_LIMIT.maxRequests, ttl: UPLOAD_RATE_LIMIT.windowMs } });
const pdfUpload = FileInterceptor(UPLOAD_LIMITS.fileField, { limits: { fileSize: UPLOAD_LIMITS.maxFileBytes } });

@Controller('documents')
@UsePipes(apiValidationPipe)
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @HttpCode(202)
  @uploadThrottle
  @UseInterceptors(pdfUpload)
  async create(@Body() dto: CreateDocumentDto, @UploadedFile() file?: UploadedPdf): Promise<DocumentSummary> {
    try {
      return unwrap(await this.documentsService.createDocument(dto, file));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }

  @Get()
  async list(): Promise<DocumentSummary[]> {
    try {
      return unwrap(await this.documentsService.listDocuments());
    } catch (err: any) {
      throw toHttpError(err);
    }
  }

  @Post(':id/versions')
  @HttpCode(202)
  @uploadThrottle
  @UseInterceptors(pdfUpload)
  async createVersion(@Param('id', ParseIdPipe) id: string, @UploadedFile() file?: UploadedPdf): Promise<DocumentSummary> {
    try {
      return unwrap(await this.documentsService.createVersion(id, file));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }

  @Get(':id')
  async get(@Param('id', ParseIdPipe) id: string, @Query() query: DocumentQueryDto): Promise<DocumentDetail> {
    try {
      return unwrap(await this.documentsService.getDocument(id, query.version));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }

  @Get(':id/progress')
  async progress(@Param('id', ParseIdPipe) id: string): Promise<ProgressCounts> {
    try {
      return unwrap(await this.documentsService.getProgress(id));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }

  @Get(':id/versions/:versionNumber/text')
  async text(@Param('id', ParseIdPipe) id: string, @Param('versionNumber', ParseIntPipe) versionNumber: number): Promise<VersionText> {
    try {
      return unwrap(await this.documentsService.getVersionText(id, versionNumber));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }

  @Post(':id/retry')
  @HttpCode(202)
  async retry(@Param('id', ParseIdPipe) id: string): Promise<DocumentSummary> {
    try {
      return unwrap(await this.documentsService.retry(id));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }
}
