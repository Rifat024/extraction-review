import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { REVIEW_ACTIONS, type ReviewAction } from '@lomi/contracts';
import { REVIEW_LIMITS } from '../values.constants';

export class ReviewValueDto {
  @IsIn(REVIEW_ACTIONS, { message: 'REVIEW_ACTION_INVALID' })
  action: ReviewAction;

  @IsOptional()
  @IsString({ message: 'CORRECTION_VALUE_INVALID' })
  @MaxLength(REVIEW_LIMITS.maxValueChars, { message: 'CORRECTION_VALUE_TOO_LONG' })
  value?: string;

  @IsOptional()
  @IsString({ message: 'NOTE_INVALID' })
  @MaxLength(REVIEW_LIMITS.maxNoteChars, { message: 'NOTE_TOO_LONG' })
  note?: string;
}
