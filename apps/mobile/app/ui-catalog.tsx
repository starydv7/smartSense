import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Checkbox,
  NumberField,
  PasswordField,
  RadioGroup,
  Screen,
  Select,
  Text,
  TextField,
  useTheme,
} from '@smartsense/ui';

import { InfoCard } from '@/components/InfoCard';

const sizeOptions = [
  { label: 'Small', value: 'small' },
  { label: 'Medium', value: 'medium' },
  { label: 'Large', value: 'large' },
] as const;

type Size = (typeof sizeOptions)[number]['value'];

/**
 * Reference screen for the shared form primitives and their states. Values stay in
 * local component state and are never stored or sent anywhere.
 */
export default function UiCatalogScreen() {
  const { spacing } = useTheme();
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState<number | null>(null);
  const [password, setPassword] = useState('');
  const [size, setSize] = useState<Size | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [density, setDensity] = useState<Size>('medium');
  const [showErrors, setShowErrors] = useState(false);

  const errors = {
    name: name.trim() === '' ? 'Enter a name.' : undefined,
    quantity: quantity === null || quantity < 1 ? 'Enter a whole number of at least 1.' : undefined,
    size: size === null ? 'Choose a size.' : undefined,
    agreed: agreed ? undefined : 'Tick the box to continue.',
  };
  const errorProps = (message: string | undefined) =>
    showErrors && message !== undefined ? { error: message } : {};

  return (
    <Screen
      scrollable
      edges={['bottom', 'left', 'right']}
      contentContainerStyle={{ gap: spacing.xl }}
    >
      <Text color="textSecondary">
        Shared form components from @smartsense/ui. Use Validate to see error states.
      </Text>

      <InfoCard title="Inputs">
        <TextField
          label="Name"
          required
          value={name}
          onChangeText={setName}
          placeholder="Example name"
          returnKeyType="next"
          {...errorProps(errors.name)}
        />
        <NumberField
          label="Quantity"
          required
          value={quantity}
          onChangeValue={setQuantity}
          helperText="Whole numbers only."
          {...errorProps(errors.quantity)}
        />
        <PasswordField label="Password" value={password} onChangeText={setPassword} />
        <Select
          label="Size"
          required
          options={sizeOptions}
          value={size}
          onChange={setSize}
          {...errorProps(errors.size)}
        />
      </InfoCard>

      <InfoCard title="Choices">
        <Checkbox
          label="I understand this is a demo"
          checked={agreed}
          onChange={setAgreed}
          {...errorProps(errors.agreed)}
        />
        <RadioGroup label="Density" options={sizeOptions} value={density} onChange={setDensity} />
      </InfoCard>

      <InfoCard title="States">
        <TextField
          label="Disabled field"
          value="Read only"
          disabled
          onChangeText={() => undefined}
        />
        <TextField label="Loading field" value="" loading onChangeText={() => undefined} />
        <Checkbox label="Disabled checkbox" checked disabled onChange={() => undefined} />
      </InfoCard>

      <View style={{ gap: spacing.md }}>
        <Button title="Validate" onPress={() => setShowErrors(true)} fullWidth size="large" />
        <Button
          title="Clear errors"
          variant="ghost"
          onPress={() => setShowErrors(false)}
          fullWidth
        />
      </View>
    </Screen>
  );
}
