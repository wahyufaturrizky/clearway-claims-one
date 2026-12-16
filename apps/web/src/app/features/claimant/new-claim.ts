import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatStepperModule } from '@angular/material/stepper';
import { Router, RouterLink } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { Auth } from '../../core/auth';
import { ClaimsApi } from '../../core/claims-api';
import { DayPipe, MoneyPipe, errorMessage } from '../../core/format';
import { ClaimType, TYPE_LABELS } from '../../core/models';
import { Icon } from '../../shared/icon';
import { PhotoPicker } from '../../shared/photos';
import { ModelScene } from '../../shared/scenes/model-scene';

@Component({
  selector: 'app-new-claim',
  imports: [ReactiveFormsModule, RouterLink, MatStepperModule, MatFormFieldModule, MatInputModule, MatDatepickerModule, MatButtonModule, Icon, ModelScene, PhotoPicker, DayPipe, MoneyPipe],
  template: `
    <div class="page">
      <a class="back" routerLink="/my-claims"><app-icon name="back" [size]="18" />My claims</a>
      <h1>Report an incident</h1>
      <mat-stepper linear class="card" #stepper>
        <ng-template matStepperIcon="edit"><app-icon name="check" [size]="14" /></ng-template>
        <ng-template matStepperIcon="done"><app-icon name="check" [size]="14" /></ng-template>

        <mat-step [stepControl]="incident" label="What happened">
          <form [formGroup]="incident" class="fields">
            <div class="model">@defer (on idle) { <app-model-scene [type]="incident.controls.type.value" /> }</div>
            <fieldset>
              <legend>What was damaged?</legend>
              @for (option of options; track option.type) {
                <label [class.on]="incident.controls.type.value === option.type">
                  <input type="radio" formControlName="type" [value]="option.type" />
                  <app-icon [name]="option.icon" [size]="34" /><strong>{{ option.title }}</strong><span>{{ option.hint }}</span>
                </label>
              }
            </fieldset>
            <div class="pair">
              <mat-form-field>
                <mat-label>Date of incident</mat-label>
                <input matInput [matDatepicker]="picker" [max]="today" formControlName="incidentDate" readonly (click)="picker.open()" />
                <mat-datepicker-toggle matIconSuffix [for]="picker" /><mat-datepicker #picker />
                <mat-error>Choose the date it happened.</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Where did it happen?</mat-label>
                <input matInput formControlName="incidentLocation" maxlength="200" />
                <mat-error>Enter a street, building or area.</mat-error>
              </mat-form-field>
            </div>
            <mat-form-field>
              <mat-label>Tell us what happened</mat-label>
              <textarea matInput formControlName="description" rows="5" maxlength="4000"></textarea>
              <mat-hint>What happened, what was damaged and who else was involved.</mat-hint>
              <mat-error>Please write at least 20 characters.</mat-error>
            </mat-form-field>
            <div><p class="label">Photos (optional)</p><app-photo-picker [(files)]="photos" /></div>
            <div class="actions"><button mat-flat-button matStepperNext class="big">Continue</button></div>
          </form>
        </mat-step>

        <mat-step [stepControl]="cover" label="Policy and amount">
          <form [formGroup]="cover" class="fields">
            <mat-form-field>
              <mat-label>Policy number</mat-label>
              <input matInput formControlName="policyNumber" maxlength="40" />
              <mat-hint>You can find it on your policy schedule.</mat-hint>
              <mat-error>Enter your policy number.</mat-error>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Estimated cost of the damage</mat-label>
              <span matTextPrefix>{{ currency }}&nbsp;</span>
              <input matInput type="number" min="1" step="0.01" formControlName="claimedAmount" />
              <mat-hint>Your best estimate is fine. An officer will confirm the amount.</mat-hint>
              <mat-error>Enter an amount above zero with at most two decimals.</mat-error>
            </mat-form-field>
            <div class="actions"><button mat-button matStepperPrevious type="button">Back</button><button mat-flat-button matStepperNext class="big">Continue</button></div>
          </form>
        </mat-step>

        <mat-step label="Check and submit">
          <div class="fields">
            <dl>
              <div><dt>Claim type</dt><dd>{{ types[incident.controls.type.value!] }}</dd></div>
              <div><dt>Date of incident</dt><dd>{{ incident.controls.incidentDate.value ? (incident.controls.incidentDate.value | day) : '' }}</dd></div>
              <div><dt>Location</dt><dd>{{ incident.controls.incidentLocation.value }}</dd></div>
              <div><dt>What happened</dt><dd>{{ incident.controls.description.value }}</dd></div>
              <div><dt>Photos</dt><dd>{{ photos().length || 'None' }}</dd></div>
              <div><dt>Policy number</dt><dd>{{ cover.controls.policyNumber.value }}</dd></div>
              <div><dt>Estimated cost</dt><dd>{{ cover.controls.claimedAmount.value | money: currency }}</dd></div>
            </dl>
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <div class="actions">
              <button mat-button matStepperPrevious type="button">Back</button>
              <button mat-flat-button class="big" type="button" [disabled]="busy()" (click)="submit()">{{ busy() ? 'Submitting…' : 'Submit claim' }}</button>
            </div>
          </div>
        </mat-step>
      </mat-stepper>
    </div>
  `,
  styles: `
    .page { max-width: 820px; }
    .back { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 14px; font-weight: 550; text-decoration: none; }
    mat-stepper { margin-top: 24px; padding: 12px; }
    .fields { display: grid; gap: 22px; padding: 16px 0 8px; }
    .model { height: 230px; border-radius: 14px; background: radial-gradient(circle at 50% 40%, #fff, var(--petrol-soft)); overflow: hidden; }
    app-model-scene { height: 100%; }
    fieldset { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 0; padding: 0; border: 0; }
    .label { margin-bottom: 10px; font-weight: 600; }
    legend { margin-bottom: 10px; font-weight: 600; }
    fieldset label { position: relative; display: grid; gap: 2px; padding: 20px; border: 2px solid var(--line); border-radius: 14px; cursor: pointer; transition: border-color 0.15s, background 0.15s; }
    fieldset label app-icon { margin-bottom: 10px; color: var(--petrol); }
    fieldset label span { color: var(--muted); font-size: 0.9rem; }
    fieldset label.on { border-color: var(--petrol); background: var(--petrol-soft); }
    fieldset label:has(:focus-visible) { outline: 3px solid var(--signal); outline-offset: 2px; }
    fieldset label input { position: absolute; opacity: 0; }
    .pair { display: grid; grid-template-columns: 1fr 1.6fr; gap: 14px; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; }
    dl div { display: grid; grid-template-columns: 170px 1fr; gap: 16px; padding: 13px 0; border-bottom: 1px solid var(--line); }
    dt { color: var(--muted); }
    dd { font-weight: 550; overflow-wrap: anywhere; }
    @media (max-width: 640px) { .pair { grid-template-columns: 1fr; } fieldset label { padding: 14px; } dl div { grid-template-columns: 1fr; gap: 2px; } }
  `,
})
export class NewClaimPage {
  private readonly api = inject(ClaimsApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly currency = inject(Auth).user()?.currency ?? 'SGD';
  protected readonly types = TYPE_LABELS;
  protected readonly today = new Date();
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly photos = signal<File[]>([]);
  /** Stays the same while this form is open, so pressing submit again after a timeout is safe. */
  private readonly submissionKey = crypto.randomUUID();
  protected readonly options = [
    { type: 'MOTOR', icon: 'car', title: 'My vehicle', hint: 'Collision, theft or weather' },
    { type: 'PROPERTY', icon: 'home', title: 'My home or contents', hint: 'Water, fire, theft or storm' },
  ] as const;
  protected readonly incident = new FormGroup({
    type: this.fb.control<ClaimType>('MOTOR'),
    incidentDate: new FormControl<Date | null>(null, Validators.required),
    incidentLocation: this.fb.control('', [Validators.required, Validators.pattern(/\S/)]),
    description: this.fb.control('', [Validators.required, Validators.pattern(/^\s*\S[\s\S]{18,}\S\s*$/)]),
  });
  protected readonly cover = new FormGroup({
    policyNumber: this.fb.control('', [Validators.required, Validators.pattern(/\S/)]),
    claimedAmount: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01), Validators.pattern(/^\d{1,15}(\.\d{1,2})?$/)]),
  });

  protected submit() {
    const incident = this.incident.getRawValue();
    const cover = this.cover.getRawValue();
    if (this.busy() || !incident.incidentDate || cover.claimedAmount === null) return;
    this.busy.set(true);
    this.error.set('');
    const d = incident.incidentDate;
    const pad = (n: number) => String(n).padStart(2, '0');
    this.api.submit({
      type: incident.type,
      incidentLocation: incident.incidentLocation,
      description: incident.description,
      policyNumber: cover.policyNumber,
      claimedAmount: cover.claimedAmount,
      // The calendar day the claimant picked, not that moment converted to UTC.
      incidentDate: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    }, this.submissionKey).pipe(
      // The claim is safe once it is saved. A photo that fails can be added again on the claim page.
      switchMap((claim) => (this.photos().length
        ? this.api.addPhotos(claim.summary.id, this.photos()).pipe(catchError(() => of(claim))) : of(claim))),
    ).subscribe({
      next: (claim) => this.router.navigate(['/my-claims', claim.summary.id]),
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}
