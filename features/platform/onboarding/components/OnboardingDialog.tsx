'use client';

import React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CircleCheck,
  Loader2,
  Package,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge-button';
import { CustomSetupSteps } from './CustomSetupSteps';
import { SalonDetailsFields, salonDetailsFromSeed, salonDetailsReady, type SalonDetails } from './SalonDetailsFields';
import { SectionRenderer } from './SectionRenderer';
import { useOnboardingState } from '../hooks/useOnboardingState';
import { useOnboardingApi } from '../hooks/useOnboardingApi';
import { getItemsFromJsonData } from '../utils/dataUtils';
import { SALON_TEMPLATES, SECTION_DEFINITIONS } from '../config/templates';

interface OnboardingDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const getDisplayNames = (selectedTemplate: 'full' | 'minimal' | 'custom', currentJsonData: any) => {
  if (!currentJsonData) return SALON_TEMPLATES[selectedTemplate].displayNames;

  return {
    salonInfo: getItemsFromJsonData(currentJsonData, 'salonInfo'),
    categories: getItemsFromJsonData(currentJsonData, 'categories'),
    services: getItemsFromJsonData(currentJsonData, 'services'),
    staff: getItemsFromJsonData(currentJsonData, 'staff'),
    clients: getItemsFromJsonData(currentJsonData, 'clients'),
    intakeForms: getItemsFromJsonData(currentJsonData, 'intakeForms'),
    memberships: getItemsFromJsonData(currentJsonData, 'memberships'),
    retail: getItemsFromJsonData(currentJsonData, 'retail'),
    appointments: getItemsFromJsonData(currentJsonData, 'appointments'),
  };
};

const templateOptions = [
  {
    value: 'minimal' as const,
    title: 'Essential Booking Setup',
    description: 'Core services, artists, images, schedules, and booking data.',
    icon: Package,
  },
  {
    value: 'full' as const,
    title: 'Complete Salon Setup',
    description: 'Services, artists, clients, memberships, images, and bookings.',
    icon: Building2,
  },
  {
    value: 'custom' as const,
    title: 'Custom Setup',
    description: 'Copy and edit the JSON seed before running setup.',
    icon: CircleCheck,
  },
];

const OnboardingDialog: React.FC<OnboardingDialogProps> = ({ isOpen, onClose }) => {
  const onboardingState = useOnboardingState();
  const {
    step,
    selectedTemplate,
    currentJsonData,
    customJsonApplied,
    progressMessage,
    loadingItems,
    completedItems,
    error,
    itemErrors,
    isLoading,
    setStep,
    setSelectedTemplate,
    setCurrentJsonData,
    setCustomJsonApplied,
    setProgress,
    setItemLoading,
    setItemCompleted,
    setItemError,
    setError,
    setIsLoading,
    resetOnboardingState,
  } = onboardingState;

  // The salon's own name and contact details, typed by the owner. They replace the seed's salonInfo.
  const [salonDetails, setSalonDetails] = React.useState<SalonDetails>(() => salonDetailsFromSeed(null));
  const setupJson = React.useMemo(
    () => (currentJsonData ? { ...currentJsonData, salonInfo: { ...currentJsonData.salonInfo, ...salonDetails } } : currentJsonData),
    [currentJsonData, salonDetails],
  );
  const detailsReady = salonDetailsReady(salonDetails);

  const { runOnboarding } = useOnboardingApi({
    selectedTemplate,
    currentJsonData: setupJson,
    completedItems,
    setProgress,
    setItemLoading,
    setItemCompleted,
    setItemError,
    setStep,
    setError,
    setIsLoading,
    resetOnboardingState,
  });

  if (!isOpen) return null;

  const displayNames = getDisplayNames(selectedTemplate, setupJson);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-[95vw] flex-col overflow-hidden p-0 gap-0 sm:max-w-4xl">
        <DialogHeader className="border-b px-4 sm:px-6 py-4 mb-0 shrink-0">
          <DialogTitle>Salon Setup</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          <div className="order-1 flex shrink-0 flex-col lg:order-none lg:w-80 lg:justify-between lg:border-r">
            <div className="flex-1">
              <div className="p-4 sm:p-6">
                <div className="flex items-center space-x-3">
                  <div className="inline-flex shrink-0 items-center justify-center rounded-sm bg-muted p-3">
                    <Sparkles className="size-5 text-foreground" aria-hidden={true} />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-medium text-foreground">Salon Setup</h3>
                    <p className="text-sm text-muted-foreground">
                      {step === 'done'
                        ? 'Your salon is ready'
                        : selectedTemplate === 'custom'
                        ? 'Customize the salon seed JSON'
                        : 'Configure salon business data'}
                    </p>
                  </div>
                </div>
                <Separator className="my-4" />

                {step === 'done' ? (
                  <>
                    <h4 className="text-sm font-medium text-foreground mb-2">Setup Complete</h4>
                    <p className="text-sm text-muted-foreground mb-4">
                      Your {selectedTemplate === 'minimal' ? 'essential' : 'complete'} salon setup is ready to use.
                    </p>
                    <div className="flex items-center space-x-2 text-sm text-emerald-600 dark:text-emerald-500 mb-4">
                      <CircleCheck className="h-4 w-4 fill-emerald-500 text-background" />
                      <span>Onboarding complete</span>
                    </div>

                    <div className="space-y-3 text-sm">
                      <SummaryLine count={displayNames.categories.length} label="service category" />
                      <SummaryLine count={displayNames.services.length} label="service" />
                      <SummaryLine count={displayNames.staff.length} label="staff profile" />
                      <SummaryLine count={displayNames.clients.length} label="client profile" />
                      <SummaryLine count={displayNames.appointments.length} label="appointment" />
                    </div>
                  </>
                ) : !isLoading ? (
                  <>
                    <h4 className="text-sm font-medium text-foreground mb-4">Setup Type</h4>

                    <div className="block lg:hidden">
                      <Select
                        value={selectedTemplate}
                        onValueChange={(value) => setSelectedTemplate(value as 'minimal' | 'full' | 'custom')}
                      >
                        <SelectTrigger className="w-full h-auto py-3">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {templateOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              <div className="flex flex-col items-start text-left">
                                <span className="font-medium">{option.title}</span>
                                <span className="text-xs text-muted-foreground">{option.description}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="hidden lg:block">
                      <RadioGroup
                        value={selectedTemplate}
                        onValueChange={(value) => setSelectedTemplate(value as 'minimal' | 'full' | 'custom')}
                        className="space-y-4"
                      >
                        {templateOptions.map((option) => {
                          const Icon = option.icon;
                          const isSelected = selectedTemplate === option.value;

                          return (
                            <div
                              key={option.value}
                              className={`border p-4 rounded-md transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                                  : 'hover:border-blue-200'
                              }`}
                              onClick={() => setSelectedTemplate(option.value)}
                            >
                              <div className="flex gap-4">
                                <div className="flex-shrink-0 mt-[3px]">
                                  <Icon className={`h-5 w-5 ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground'}`} />
                                </div>
                                <div className="flex-1">
                                  <RadioGroupItem value={option.value} id={option.value} className="sr-only" />
                                  <Label htmlFor={option.value} className="flex-1 cursor-pointer">
                                    <div className="font-medium text-base mb-1">{option.title}</div>
                                    <div className="text-sm text-muted-foreground">{option.description}</div>
                                  </Label>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </RadioGroup>
                    </div>
                  </>
                ) : (
                  <>
                    <h4 className="text-sm font-medium text-foreground">
                      Creating {selectedTemplate === 'minimal' ? 'Basic' : 'Complete'} Setup
                    </h4>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{progressMessage}</p>
                  </>
                )}
              </div>
            </div>

            <div className="hidden lg:flex flex-col border-t mt-auto">
              {error && !isLoading && step !== 'done' && <ErrorBadge />}
              <DialogActions step={step} isLoading={isLoading} runOnboarding={runOnboarding} canRun={detailsReady} />
            </div>
          </div>

          <div className="order-2 min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:order-none">
            {selectedTemplate === 'custom' && step === 'template' && !customJsonApplied ? (
              <CustomSetupSteps
                currentJson={currentJsonData}
                onJsonUpdate={(newJsonData) => {
                  setCurrentJsonData(newJsonData);
                  setSalonDetails(salonDetailsFromSeed(newJsonData?.salonInfo, salonDetails));
                  setCustomJsonApplied(true);
                }}
                onBack={() => setCustomJsonApplied(false)}
              />
            ) : (
              <>
              {step === 'template' && !isLoading ? (
                <SalonDetailsFields value={salonDetails} onChange={setSalonDetails} />
              ) : null}
              <SectionRenderer
                sections={SECTION_DEFINITIONS}
                selectedTemplate={selectedTemplate}
                isLoading={isLoading}
                loadingItems={loadingItems}
                completedItems={completedItems}
                itemErrors={itemErrors}
                error={error}
                step={step}
                currentJsonData={setupJson}
              />
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col border-t lg:hidden">
          {error && !isLoading && step !== 'done' && <ErrorBadge />}
          <DialogActions step={step} isLoading={isLoading} runOnboarding={runOnboarding} canRun={detailsReady} />
        </div>
      </DialogContent>
    </Dialog>
  );
};

function SummaryLine({ count, label }: { count: number; label: string }) {
  return (
    <div className="flex items-center space-x-2 text-muted-foreground">
      <CircleCheck className="h-4 w-4 fill-muted-foreground text-background" />
      <span className="font-medium">
        {count} {label}{count === 1 ? '' : 's'} created
      </span>
    </div>
  );
}

function ErrorBadge() {
  return (
    <Badge color="rose" className="rounded-none gap-3 text-sm border-b">
      <AlertCircle className="size-4 sm:size-7" />
      <span className="text-xs sm:text-sm">
        Setup hit an error. Check the failed item tooltip for details; already-created records are safe to keep.
      </span>
    </Badge>
  );
}

function DialogActions({
  step,
  isLoading,
  runOnboarding,
  canRun,
}: {
  step: 'template' | 'progress' | 'done';
  isLoading: boolean;
  runOnboarding: () => void;
  canRun: boolean;
}) {
  return (
    <div className="flex items-center justify-between p-4">
      {step === 'done' ? (
        <div className="flex flex-col sm:flex-row gap-2 w-full">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="w-full sm:w-auto">
              Close
            </Button>
          </DialogClose>
          <Button asChild className="w-full sm:w-auto">
            <a href="/" target="_blank" rel="noopener noreferrer">
              View salon storefront
              <ArrowUpRight className="ml-1.5 h-4 w-4" />
            </a>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row gap-2 w-full">
          <DialogClose asChild>
            <Button type="button" variant="ghost" disabled={isLoading} className="w-full sm:w-auto">
              Cancel
            </Button>
          </DialogClose>
          {isLoading ? (
            <Button disabled className="w-full sm:w-auto">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Creating...
            </Button>
          ) : (
            <Button onClick={runOnboarding} disabled={!canRun} title={canRun ? undefined : 'Add your salon name and address first'} className="w-full sm:w-auto">
              Confirm
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default OnboardingDialog;
