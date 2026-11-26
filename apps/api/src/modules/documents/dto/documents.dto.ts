import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { DOCUMENT_TYPES, type DocumentType } from '@lomi/contracts';
import { UPLOAD_LIMITS } from '../documents.constants';

export class CreateDocumentDto {
  @IsIn(DOCUMENT_TYPES, { message: 'DOCUMENT_TYPE_INVALID' })
  type: DocumentType;

  @IsOptional()
  @IsString({ message: 'TITLE_INVALID' })
  @MaxLength(UPLOAD_LIMITS.maxTitleChars, { message: 'TITLE_TOO_LONG' })
  title?: string;
}

export class DocumentQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'VERSION_INVALID' })
  @Min(1, { message: 'VERSION_INVALID' })
  version?: number;
}
